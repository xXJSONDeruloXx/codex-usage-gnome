import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Util from 'resource:///org/gnome/shell/misc/util.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';


const IMPLEMENTATION_FILENAME = 'codex-usage-impl.js';
const HOT_RELOAD_INTERVAL_SECONDS = 1;


// GNOME keeps extension ES modules cached on Wayland. Keep this loader stable
// and re-evaluate the implementation source when it changes on disk.
export default class CodexUsageExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._implementationPath = GLib.build_filenamev([
            this.path,
            IMPLEMENTATION_FILENAME,
        ]);
        this._implementationMtime = this._getImplementationMtime();
        this._implementation = null;
        this._hotReloadTimeoutId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            HOT_RELOAD_INTERVAL_SECONDS,
            () => {
                this._checkForImplementationChanges();
                return GLib.SOURCE_CONTINUE;
            },
        );

        this._loadImplementation();
    }

    _getImplementationMtime() {
        const file = Gio.File.new_for_path(this._implementationPath);
        try {
            const info = file.query_info(
                'time::modified,time::modified-usec,standard::size',
                Gio.FileQueryInfoFlags.NONE,
                null,
            );
            return [
                info.get_attribute_as_string('time::modified'),
                info.get_attribute_as_string('time::modified-usec'),
                info.get_size(),
            ].join(':');
        } catch {
            return null;
        }
    }

    _readImplementationFactory() {
        const file = Gio.File.new_for_path(this._implementationPath);
        const [success, contents] = file.load_contents(null);
        if (!success)
            throw new Error(`Unable to read ${IMPLEMENTATION_FILENAME}`);

        const source = new TextDecoder().decode(contents);
        const factory = eval(`(${source}\n)`);
        if (typeof factory !== 'function')
            throw new Error(`${IMPLEMENTATION_FILENAME} did not define a factory`);

        return factory;
    }

    _loadImplementation() {
        const factory = this._readImplementationFactory();
          const Implementation = factory({
              Gio,
              GLib,
              Clutter,
              St,
              Main,
              PanelMenu,
              PopupMenu,
              Util,
          });
        this._implementation = new Implementation(this.path, this._settings);
        this._implementation.enable();
    }

    _checkForImplementationChanges() {
        if (!this._implementation)
            return;

        const mtime = this._getImplementationMtime();
        if (!mtime || mtime === this._implementationMtime)
            return;

        this._implementationMtime = mtime;
        this._reloadImplementation();
    }

    _reloadImplementation() {
        let factory;
        try {
            factory = this._readImplementationFactory();
        } catch (error) {
            log(`Codex Usage: hot reload skipped: ${error.message}`);
            return;
        }

        const oldImplementation = this._implementation;
        try {
              const Implementation = factory({
                  Gio,
                  GLib,
                  Clutter,
                  St,
                  Main,
                  PanelMenu,
                  PopupMenu,
                  Util,
              });

            oldImplementation?.disable();
            const newImplementation = new Implementation(this.path, this._settings);
            newImplementation.enable();
            this._implementation = newImplementation;
        } catch (error) {
            log(`Codex Usage: hot reload failed: ${error.message}`);
            try {
                oldImplementation?.enable();
                this._implementation = oldImplementation;
            } catch (restoreError) {
                log(`Codex Usage: unable to restore previous implementation: ${restoreError.message}`);
                this._implementation = null;
            }
        }
    }

    disable() {
        if (this._hotReloadTimeoutId) {
            GLib.Source.remove(this._hotReloadTimeoutId);
            this._hotReloadTimeoutId = 0;
        }
        this._implementation?.disable();
        this._implementation = null;
        this._settings = null;
    }
}
