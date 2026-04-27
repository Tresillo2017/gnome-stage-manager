import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const DATA_PATH = GLib.build_filenamev([
    GLib.get_user_data_dir(), 'gnome-stage-manager', 'groups.json'
]);

function uuid() {
    return GLib.uuid_string_random();
}

export class GroupManager {
    constructor() {
        this._groups = [];
        this._activeGroupId = null;
        this._load();
    }

    createGroup(workspaceIndex, windows = []) {
        const group = {
            id: uuid(),
            workspaceIndex,
            windowIds: windows.map(w => w.get_stable_sequence()),
            thumbnailLayout: { x: 0, y: 0, width: 100, height: 80 },
            createdAt: Date.now(),
        };
        this._groups.push(group);
        this._save();
        return group;
    }

    getGroups(workspaceIndex) {
        return this._groups.filter(g => g.workspaceIndex === workspaceIndex);
    }

    getGroupById(id) {
        return this._groups.find(g => g.id === id) ?? null;
    }

    getActiveGroup() {
        return this._groups.find(g => g.id === this._activeGroupId) ?? null;
    }

    setActiveGroup(id) {
        this._activeGroupId = id;
    }

    addWindowToGroup(window, groupId) {
        const group = this.getGroupById(groupId);
        if (!group) return;
        const seq = window.get_stable_sequence();
        if (!group.windowIds.includes(seq))
            group.windowIds.push(seq);
        this._save();
    }

    removeWindowFromGroup(window) {
        const seq = window.get_stable_sequence();
        for (const group of this._groups) {
            const idx = group.windowIds.indexOf(seq);
            if (idx !== -1) {
                group.windowIds.splice(idx, 1);
                if (group.windowIds.length === 0)
                    this._dissolveGroup(group.id);
                break;
            }
        }
        this._save();
    }

    switchToGroup(id) {
        const prev = this.getActiveGroup();
        this.setActiveGroup(id);
        this._save();
        return { prev, next: this.getGroupById(id) };
    }

    _dissolveGroup(id) {
        this._groups = this._groups.filter(g => g.id !== id);
        if (this._activeGroupId === id)
            this._activeGroupId = this._groups[0]?.id ?? null;
    }

    _save() {
        try {
            const dir = Gio.File.new_for_path(GLib.path_get_dirname(DATA_PATH));
            if (!dir.query_exists(null))
                dir.make_directory_with_parents(null);
            const file = Gio.File.new_for_path(DATA_PATH);
            const payload = new TextEncoder().encode(
                JSON.stringify({ activeGroupId: this._activeGroupId, groups: this._groups })
            );
            file.replace_contents(payload, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        } catch (e) {
            console.error(`[StageManager] Failed to save groups: ${e}`);
        }
    }

    _load() {
        const file = Gio.File.new_for_path(DATA_PATH);
        if (!file.query_exists(null)) return;
        try {
            const [, contents] = file.load_contents(null);
            const data = JSON.parse(new TextDecoder().decode(contents));
            this._groups = data.groups ?? [];
            this._activeGroupId = data.activeGroupId ?? null;
        } catch (_) {
            this._groups = [];
            this._activeGroupId = null;
        }
    }

    pruneDeadWindows(liveSequences) {
        for (const group of this._groups)
            group.windowIds = group.windowIds.filter(id => liveSequences.has(id));
        this._groups = this._groups.filter(g => g.windowIds.length > 0);
        if (!this._groups.find(g => g.id === this._activeGroupId))
            this._activeGroupId = this._groups[0]?.id ?? null;
        this._save();
    }

    flush() {
        this._save();
    }
}
