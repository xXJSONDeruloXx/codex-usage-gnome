import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';


const PANEL_POSITIONS = [
    {id: 'left', label: 'Left'},
    {id: 'center', label: 'Center'},
    {id: 'right', label: 'Right'},
];

const ICONS = [
    {id: 'gpt', label: 'GPT / ChatGPT logo'},
    {id: 'activity', label: 'Activity'},
    {id: 'terminal', label: 'Terminal'},
    {id: 'science', label: 'Science'},
    {id: 'star', label: 'Star'},
];


export default class CodexUsagePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({
            title: 'Codex Usage',
            icon_name: 'system-run-symbolic',
        });

        const indicatorGroup = new Adw.PreferencesGroup({
            title: 'Indicator',
            description: 'Choose how the Codex usage indicator appears in the top bar.',
        });

        const refreshRow = new Adw.SpinRow({
            title: 'Refresh interval',
            subtitle: 'How often to check your remaining Codex usage',
            adjustment: new Gtk.Adjustment({
                lower: 1,
                upper: 60,
                step_increment: 1,
                page_increment: 5,
            }),
            numeric: true,
            digits: 0,
        });
        settings.bind('refresh-interval', refreshRow, 'value', 0);
        indicatorGroup.add(refreshRow);

        const iconRow = new Adw.ComboRow({
            title: 'Icon',
            subtitle: 'Select the symbol shown beside the percentage',
            model: createStringList(ICONS),
        });
        bindStringChoice(settings, 'icon', iconRow, ICONS);
        indicatorGroup.add(iconRow);

        const showIconRow = new Adw.SwitchRow({
            title: 'Show icon',
            subtitle: 'Show or hide the icon while keeping the percentage visible',
        });
        settings.bind('show-icon', showIconRow, 'active', 0);
        indicatorGroup.add(showIconRow);

        const positionRow = new Adw.ComboRow({
            title: 'Panel position',
            subtitle: 'Choose the GNOME top-bar section used by the indicator',
            model: createStringList(PANEL_POSITIONS),
        });
        bindStringChoice(settings, 'panel-position', positionRow, PANEL_POSITIONS);
        indicatorGroup.add(positionRow);

        page.add(indicatorGroup);
        window.add(page);
        window.set_default_size(520, 420);
    }
}


function createStringList(options) {
    const list = new Gtk.StringList();
    for (const option of options)
        list.append(option.label);
    return list;
}


function bindStringChoice(settings, key, row, options) {
    const updateRow = () => {
        const selected = options.findIndex(option => option.id === settings.get_string(key));
        row.set_selected(Math.max(0, selected));
    };

    updateRow();
    row.connect('notify::selected', () => {
        const option = options[row.get_selected()];
        if (option && option.id !== settings.get_string(key))
            settings.set_string(key, option.id);
    });
    settings.connect(`changed::${key}`, updateRow);
}
