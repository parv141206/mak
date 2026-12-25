import Gio from 'gi://Gio';
import {hasSetting} from '../compatibility.js';
import {surfaceStyle} from '../utils/widget.js';
import {WIDGETS} from './catalog.js';


const ACCENT_COLORS = {
	blue: '#3584e4',
	teal: '#2190a4',
	green: '#3a944a',
	yellow: '#c88800',
	orange: '#ed5b00',
	red: '#e62d42',
	pink: '#d56199',
	purple: '#9141ac',
	slate: '#6f8396',
};

function accentColor(settings) {
	const accent = hasSetting(settings, 'accent-color') ? settings.get_string('accent-color') : 'blue';

	return ACCENT_COLORS[accent] ?? ACCENT_COLORS.blue;
};

function darkStyleEnabled(settings) {
	return settings.get_string('color-scheme') === 'prefer-dark';
};

export class DesktopTheme {
	constructor(settings) {
		this._layoutSettings = settings;
		this._interfaceSettings = null;
	};

	enable(onChanged, onAccentChanged) {
		this._interfaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
		this._interfaceSettings.connectObject('changed::color-scheme', onChanged, this);

		if (hasSetting(this._interfaceSettings, 'accent-color')) {
			this._interfaceSettings.connectObject('changed::accent-color', () => {
				onChanged();
				onAccentChanged(this.accent);
			}, this);
		};
		this._layoutSettings.connectObject(
			'changed::style-border-radius', onChanged,
			'changed::style-background-blur', onChanged,
			this);
	};

	destroy() {
		this._interfaceSettings?.disconnectObject(this);
		this._layoutSettings.disconnectObject(this);
		this._interfaceSettings = null;
		this._layoutSettings = null;
	};

	get accent() {
		return accentColor(this._interfaceSettings);
	};

	current() {
		const dark = darkStyleEnabled(this._interfaceSettings);
		const blur = this._layoutSettings.get_boolean('style-background-blur');

		// mak / Tahoe glass: a thin tint over the blurred wallpaper, 1px light rim.
		return {
			dark,
			blur,
			accent: accentColor(this._interfaceSettings),
			background: blur
				? dark ? 'rgba(30, 30, 36, 0.40)' : 'rgba(246, 246, 250, 0.60)'
				: dark ? '#1c1c1e' : '#f5f5f7',
			border: blur
				? dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.62)'
				: dark ? '#3a3a3c' : '#d8d8dc',
			text: dark ? '#f5f5f7' : '#1d1d1f',
			muted: dark ? 'rgba(235, 235, 245, 0.62)' : 'rgba(60, 60, 67, 0.66)',
			radius: this._layoutSettings.get_int('style-border-radius'),
		};
	};

	styleForWidget(widget, theme = this.current()) {
		return WIDGETS.get(widget.type)?.style?.(theme) ?? surfaceStyle(theme);
	};
};
