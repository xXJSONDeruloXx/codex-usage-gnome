({Gio, GLib, Clutter, St, Main, PanelMenu, PopupMenu, Util}) => {
    const GPT_ICON_PATH = '/usr/share/pixmaps/chatgpt.png';
    const ICON_NAMES = {
        activity: 'system-run-symbolic',
        terminal: 'utilities-terminal-symbolic',
        science: 'applications-science-symbolic',
        star: 'starred-symbolic',
    };


    class CodexUsageIndicator {
        constructor(extensionPath, settings) {
            this._extensionPath = extensionPath;
            this._settings = settings;
            this._destroyed = false;
            this._refreshInFlight = false;
            this._process = null;
            this._cancellable = null;
            this._timeoutId = 0;

            this._button = new PanelMenu.Button(0.0, 'Codex Usage', false);
            this._button.add_style_class_name('codex-usage-indicator');

            const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
            this._icon = this._createIcon();
            this._icon.visible = this._settings.get_boolean('show-icon');
            this._label = new St.Label({
                text: '—',
                y_align: Clutter.ActorAlign.CENTER,
            });
            box.add_child(this._icon);
            box.add_child(this._label);
            this._button.add_child(box);
            Main.panel.addToStatusArea(
                'codex-usage',
                this._button,
                1,
                this._settings.get_string('panel-position'),
            );

            this._detailsItem = new PopupMenu.PopupMenuItem('Loading…', {reactive: false});
            this._button.menu.addMenuItem(this._detailsItem);
            this._button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

            this._refreshItem = new PopupMenu.PopupMenuItem('Refresh now');
            this._refreshItem.connect('activate', () => this._refresh());
            this._button.menu.addMenuItem(this._refreshItem);

            this._openItem = new PopupMenu.PopupMenuItem('Open Codex');
            this._openItem.connect('activate', () => {
                try {
                    Util.spawn(['chatgpt']);
                } catch (error) {
                    log(`Codex Usage: unable to open Codex: ${error.message}`);
                }
            });
            this._button.menu.addMenuItem(this._openItem);

            this._button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            this._preferencesItem = new PopupMenu.PopupMenuItem('Preferences');
            this._preferencesItem.connect('activate', () => {
                try {
                    Util.spawn(['gnome-extensions', 'prefs', 'codex-usage@local']);
                } catch (error) {
                    log(`Codex Usage: unable to open preferences: ${error.message}`);
                }
            });
            this._button.menu.addMenuItem(this._preferencesItem);

            this._scheduleRefresh();
            this._refresh();
        }

        _createIcon() {
            const icon = this._settings.get_string('icon');
            const commonOptions = {
                icon_size: 16,
                style_class: 'system-status-icon',
            };

            if (icon === 'gpt') {
                const file = Gio.File.new_for_path(GPT_ICON_PATH);
                if (file.query_exists(null))
                    return new St.Icon({gicon: new Gio.FileIcon({file}), ...commonOptions});
            }

            return new St.Icon({
                icon_name: ICON_NAMES[icon] ?? ICON_NAMES.activity,
                ...commonOptions,
            });
        }

        _scheduleRefresh() {
            const minutes = Math.max(1, this._settings.get_int('refresh-interval'));
            this._timeoutId = GLib.timeout_add_seconds(
                GLib.PRIORITY_DEFAULT,
                minutes * 60,
                () => {
                    this._refresh();
                    return GLib.SOURCE_CONTINUE;
                },
            );
        }

        _helperPath() {
            return GLib.build_filenamev([this._extensionPath, 'codex-usage-helper']);
        }

        _refresh() {
            if (this._destroyed || this._refreshInFlight)
                return;

            this._refreshInFlight = true;
            this._refreshItem.setSensitive(false);
            this._runHelper().then(data => {
                if (!this._destroyed)
                    this._showData(data);
            }).catch(error => {
                if (!this._destroyed)
                    this._showError(error);
            }).finally(() => {
                this._refreshInFlight = false;
                if (!this._destroyed)
                    this._refreshItem.setSensitive(true);
            });
        }

        _runHelper() {
            return new Promise((resolve, reject) => {
                const launcher = new Gio.SubprocessLauncher({
                    flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
                });
                let process;
                try {
                    process = launcher.spawnv([this._helperPath()]);
                } catch (error) {
                    reject(error);
                    return;
                }

                const cancellable = new Gio.Cancellable();
                this._process = process;
                this._cancellable = cancellable;
                process.communicate_utf8_async(null, cancellable, (_source, result) => {
                    try {
                        const [, stdout] = process.communicate_utf8_finish(result);
                        const payload = JSON.parse(stdout.trim());
                        if (payload.error)
                            throw new Error(payload.error);
                        resolve(payload);
                    } catch (error) {
                        reject(error);
                    } finally {
                        if (this._process === process)
                            this._process = null;
                        if (this._cancellable === cancellable)
                            this._cancellable = null;
                    }
                });
            });
        }

        _formatReset(timestamp) {
            if (!Number.isInteger(timestamp))
                return 'unknown';
            return new Date(timestamp * 1000).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
            });
        }

        _formatDuration(minutes) {
            if (!Number.isInteger(minutes))
                return 'current window';
            if (minutes % 10080 === 0)
                return `${minutes / 10080}-week window`;
            if (minutes % 1440 === 0)
                return `${minutes / 1440}-day window`;
            return `${minutes}-minute window`;
        }

        _windowSummary(name, window) {
            const duration = this._formatDuration(window.windowDurationMins);
            const reset = this._formatReset(window.resetsAt);
            return `${name}: ${window.remainingPercent}% left · ${duration} · resets ${reset}`;
        }

        _showData(data) {
            const remaining = Number(data.remainingPercent);
            if (!Number.isFinite(remaining))
                throw new Error('Codex returned an invalid remaining percentage');

            this._label.set_text(`${Math.round(remaining)}%`);
            const windows = data.windows ?? {};
            const summaries = Object.entries(windows).map(([name, window]) =>
                this._windowSummary(name, window));
            const plan = data.planType ? `Plan: ${data.planType} · ` : '';
            const details = `${plan}${Math.round(remaining)}% remaining`;
            this._detailsItem.label.set_text(details);
            this._button.accessible_name = `Codex usage: ${details}`;
            if (typeof this._button.set_tooltip_text === 'function')
                this._button.set_tooltip_text(summaries.join('\n'));
        }

        _showError(error) {
            this._label.set_text('?');
            const message = error?.message || 'usage unavailable';
            this._detailsItem.label.set_text('Codex usage unavailable · click Refresh');
            this._button.accessible_name = `Codex usage unavailable: ${message}`;
            if (typeof this._button.set_tooltip_text === 'function')
                this._button.set_tooltip_text(message);
            log(`Codex Usage: ${message}`);
        }

        destroy() {
            this._destroyed = true;
            if (this._timeoutId) {
                GLib.Source.remove(this._timeoutId);
                this._timeoutId = 0;
            }
            this._cancellable?.cancel();
            this._button.destroy();
        }
    }


    return class CodexUsageImplementation {
        constructor(extensionPath, settings) {
            this._extensionPath = extensionPath;
            this._settings = settings;
            this._settingsChangedId = 0;
            this._indicator = null;
        }

        enable() {
            this._settingsChangedId = this._settings.connect('changed', () => this._rebuild());
            this._rebuild();
        }

        _rebuild() {
            this._indicator?.destroy();
            this._indicator = new CodexUsageIndicator(this._extensionPath, this._settings);
        }

        disable() {
            if (this._settingsChangedId)
                this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = 0;
            this._indicator?.destroy();
            this._indicator = null;
        }
    };
}
