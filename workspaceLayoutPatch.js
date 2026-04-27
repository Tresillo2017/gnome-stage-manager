import * as WorkspaceLayoutModule from 'resource:///org/gnome/shell/ui/workspaceLayout.js';

const STRIP_WIDTH = 120;

let _origLayoutWindows = null;

export function applyPatch() {
    const WL = WorkspaceLayoutModule.WorkspaceLayout ?? globalThis._workspaceLayoutClass;

    if (!WL || _origLayoutWindows) return;

    _origLayoutWindows = WL.prototype._layoutWindows;

    WL.prototype._layoutWindows = function (...args) {
        const primaryIndex = global.display.get_primary_monitor();
        const monitorIndex = this._monitor?.index ?? -1;

        if (monitorIndex === primaryIndex && this._clientArea) {
            this._clientArea.x += STRIP_WIDTH;
            this._clientArea.width -= STRIP_WIDTH;
            const result = _origLayoutWindows.apply(this, args);
            this._clientArea.x -= STRIP_WIDTH;
            this._clientArea.width += STRIP_WIDTH;
            return result;
        }

        return _origLayoutWindows.apply(this, args);
    };
}

export function removePatch() {
    if (!_origLayoutWindows) return;

    const WL = WorkspaceLayoutModule.WorkspaceLayout ?? globalThis._workspaceLayoutClass;
    if (WL) WL.prototype._layoutWindows = _origLayoutWindows;
    _origLayoutWindows = null;
}
