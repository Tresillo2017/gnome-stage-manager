import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { AnimationController } from './animationController.js';

const STRIP_WIDTH = 120;
const THUMB_W = 100;
const THUMB_H = 80;
const THUMB_RADIUS = 12;
const DEPTH_OFFSET = 4;

export class StripActor {
    constructor(groupManager, onGroupSwitch) {
        this._groupManager = groupManager;
        this._onGroupSwitch = onGroupSwitch;
        this._animCtrl = new AnimationController();
        this._thumbnails = new Map(); // groupId → { container, focusRing }
        this._menu = null;
        this._destroyed = false;

        this._actor = new St.BoxLayout({
            vertical: true,
            style_class: 'stage-manager-strip',
            reactive: false,
        });

        const monitor = Main.layoutManager.primaryMonitor;
        this._actor.set_position(0, 0);
        this._actor.set_size(STRIP_WIDTH, monitor.height);
        this._actor.style = `
            background-color: rgba(0,0,0,0.45);
            border-radius: 0 12px 12px 0;
            padding: 16px 0;
        `;

        Main.layoutManager.addChrome(this._actor, { affectsInputRegion: true });
        this._buildStrip();
    }

    _buildStrip() {
        if (this._destroyed) return;
        this._actor.destroy_all_children();
        this._thumbnails.clear();

        const wsIndex = global.workspace_manager.get_active_workspace_index();
        const groups = this._groupManager.getGroups(wsIndex);
        const activeId = this._groupManager.getActiveGroup()?.id;

        for (const group of groups) {
            if (group.id === activeId) continue;

            const container = new Clutter.Actor({ reactive: true, width: THUMB_W, height: THUMB_H });
            container.set_pivot_point(0.5, 0.5);

            const bg = new St.Widget({
                style: `background-color: rgba(255,255,255,0.08); border-radius: ${THUMB_RADIUS}px;`,
                width: THUMB_W,
                height: THUMB_H,
            });
            container.add_child(bg);

            const windows = this._getGroupWindows(group);
            windows.slice(0, 4).forEach((win, i) => {
                const winActor = win.get_compositor_private();
                if (!winActor) return;
                const clone = new Clutter.Clone({ source: winActor });
                const scale = Math.min(THUMB_W / winActor.width, THUMB_H / winActor.height) * 0.9;
                clone.set_scale(scale, scale);
                clone.set_position(
                    (THUMB_W - winActor.width * scale) / 2,
                    (THUMB_H - winActor.height * scale) / 2 + i * DEPTH_OFFSET
                );
                container.add_child(clone);
            });

            const focusRing = new St.Widget({
                style: `border: 2px solid white; border-radius: ${THUMB_RADIUS}px; background-color: rgba(255,255,255,0.05);`,
                width: THUMB_W,
                height: THUMB_H,
                opacity: 0,
            });
            focusRing.set_position(0, 0);
            container.add_child(focusRing);

            container.connect('enter-event', () => this._animCtrl.animateThumbnailHoverIn(container));
            container.connect('leave-event', () => this._animCtrl.animateThumbnailHoverOut(container));

            container.connect('button-press-event', (_actor, event) => {
                if (event.get_button() === Clutter.BUTTON_PRIMARY) {
                    this._onGroupSwitch(group.id);
                    return Clutter.EVENT_STOP;
                }
                if (event.get_button() === Clutter.BUTTON_SECONDARY) {
                    this._showContextMenu(group.id);
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            });

            const wrapper = new St.Widget({
                style: `padding: 4px ${(STRIP_WIDTH - THUMB_W) / 2}px;`,
            });
            wrapper.add_child(container);
            this._actor.add_child(wrapper);
            this._thumbnails.set(group.id, { container, focusRing });
        }
    }

    _showContextMenu(groupId) {
        if (this._menu) {
            this._menu.destroy();
            this._menu = null;
        }

        const menu = new PopupMenu.PopupMenu(this._actor, 0, St.Side.LEFT);
        Main.uiGroup.add_child(menu.actor);

        const dissolveItem = new PopupMenu.PopupMenuItem('Dissolve group');
        dissolveItem.connect('activate', () => {
            const g = this._groupManager.getGroupById(groupId);
            if (g) {
                [...g.windowIds].forEach(seq => {
                    const win = global.display.list_all_windows()
                        .find(w => w.get_stable_sequence() === seq);
                    if (win) this._groupManager.removeWindowFromGroup(win);
                });
            }
            // Let open-state-changed handle menu cleanup
            menu.close(true);
            this.repaint();
        });

        menu.addMenuItem(dissolveItem);
        menu.open(true);
        this._menu = menu;

        menu.connect('open-state-changed', (_m, open) => {
            if (!open) {
                menu.destroy();
                if (this._menu === menu) this._menu = null;
            }
        });
    }

    _getGroupWindows(group) {
        return group.windowIds
            .map(seq => this._windowBySequence(seq))
            .filter(Boolean);
    }

    _windowBySequence(seq) {
        return global.display.list_all_windows().find(w => w.get_stable_sequence() === seq) ?? null;
    }

    repaint() {
        this._animCtrl.animateCrossfade(this._actor, () => this._buildStrip());
    }

    getGroupStripPosition(groupId) {
        const entry = this._thumbnails.get(groupId);
        if (!entry) return { x: 0, y: 0 };
        const [x, y] = entry.container.get_transformed_position();
        return { x, y };
    }

    destroy() {
        this._destroyed = true;
        this._menu?.destroy();
        this._menu = null;
        Main.layoutManager.removeChrome(this._actor);
        this._actor.destroy();
    }
}
