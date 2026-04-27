import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { StageManager } from './stageManager.js';

export default class StageManagerExtension extends Extension {
    enable() {
        this._stageManager = new StageManager(this.getSettings());
        this._stageManager.enable();
    }

    disable() {
        this._stageManager?.disable();
        this._stageManager = null;
    }
}
