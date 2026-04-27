import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { GroupManager } from './groupManager.js';
import { StripActor } from './stripActor.js';
import { AnimationController } from './animationController.js';
import { applyPatch, removePatch } from './workspaceLayoutPatch.js';

export class StageManager {
    constructor(settings) {
        this._settings = settings;
        this._signals = [];
    }

    enable() {
        this._groupManager = new GroupManager();
        this._animCtrl = new AnimationController();
        this._stripActor = new StripActor(this._groupManager, id => this._switchToGroup(id));

        this._pruneDeadWindows();
        this._ensureActiveGroup();

        applyPatch();

        this._connect(global.display, 'window-created', (_, win) => this._onWindowCreated(win));
        this._connect(global.display, 'window-destroyed', (_, win) => this._onWindowDestroyed(win));
        this._connect(global.display, 'notify::focus-window', () => this._onFocusChanged());
        this._connect(global.workspace_manager, 'active-workspace-changed', () => this._onWorkspaceChanged());
    }

    disable() {
        this._signals.forEach(([obj, id]) => obj.disconnect(id));
        this._signals = [];
        removePatch();
        this._stripActor?.destroy();
        this._stripActor = null;
        this._groupManager?.flush();
        this._groupManager = null;
    }

    _connect(obj, signal, handler) {
        const id = obj.connect(signal, handler);
        this._signals.push([obj, id]);
    }

    _pruneDeadWindows() {
        const live = new Set(
            global.display.list_all_windows().map(w => w.get_stable_sequence())
        );
        this._groupManager.pruneDeadWindows(live);
    }

    _ensureActiveGroup() {
        const wsIndex = global.workspace_manager.get_active_workspace_index();
        const active = this._groupManager.getActiveGroup();

        if (!active || active.workspaceIndex !== wsIndex) {
            const wsGroups = this._groupManager.getGroups(wsIndex);
            if (wsGroups.length > 0) {
                this._groupManager.setActiveGroup(wsGroups[0].id);
            } else {
                const windows = global.display.list_all_windows().filter(
                    w => w.get_workspace().index() === wsIndex && !w.is_skip_taskbar()
                );
                const group = this._groupManager.createGroup(wsIndex, windows);
                this._groupManager.setActiveGroup(group.id);
            }
        }
    }

    _onWindowCreated(win) {
        const id = global.stage.connect('after-paint', () => {
            global.stage.disconnect(id);
            if (!this._groupManager) return;
            if (win.get_workspace()?.index() === global.workspace_manager.get_active_workspace_index()) {
                const active = this._groupManager.getActiveGroup();
                if (active) this._groupManager.addWindowToGroup(win, active.id);
            }
            this._stripActor?.repaint();
        });
        this._signals.push([global.stage, id]);
    }

    _onWindowDestroyed(win) {
        this._groupManager.removeWindowFromGroup(win);
        this._stripActor?.repaint();
    }

    _onFocusChanged() {
        this._stripActor?.repaint();
    }

    _onWorkspaceChanged() {
        this._ensureActiveGroup();
        this._stripActor?.repaint();
    }

    _switchToGroup(groupId) {
        const { prev, next } = this._groupManager.switchToGroup(groupId);
        if (!next) return;

        const outActors = (prev?.windowIds ?? [])
            .map(seq => global.display.list_all_windows().find(w => w.get_stable_sequence() === seq))
            .filter(Boolean)
            .map(w => w.get_compositor_private())
            .filter(Boolean);

        const pos = this._stripActor?.getGroupStripPosition(groupId);
        if (!pos) return;
        const { x: stripX, y: stripY } = pos;

        const inEntries = (next.windowIds ?? [])
            .map(seq => global.display.list_all_windows().find(w => w.get_stable_sequence() === seq))
            .filter(Boolean)
            .map(win => ({
                actor: win.get_compositor_private(),
                targetX: win.get_frame_rect().x,
                targetY: win.get_frame_rect().y,
            }))
            .filter(e => e.actor);

        this._animCtrl.animateOut(outActors, stripX, stripY, () => {
            this._animCtrl.animateIn(inEntries, stripX, stripY, () => {
                this._stripActor?.repaint();
            });
        });
    }
}
