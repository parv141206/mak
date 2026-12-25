// SPDX-License-Identifier: GPL-3.0-or-later
// mak: Notes widget, a sticky note on the desktop. Click to type, Escape or
// clicking elsewhere to finish; text is saved per widget under
// ~/.local/share/mak/widgets/notes/.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {surfaceStyle} from '../../utils/widget.js';
import {HORIZONTAL} from '../../compatibility.js';
import {getDataDir, loadJsonFromFileAsync, saveJsonToFile, safeStorageId} from '../../utils/storage.js';

export const type = 'notes';
export const label = 'Notes';
export const stylesheet = 'widgets/notes/stylesheet.css';
export const defaultSize = 'small';
export const supportedSizes = ['small', 'medium', 'large'];

export function style(theme) {
	return surfaceStyle(theme, {padding: '16px 18px'});
};

export function render({body, widget, theme, editMode}) {
	const file = GLib.build_filenamev([getDataDir('notes'), `note-${safeStorageId(widget?.id)}.json`]);
	const cancellable = new Gio.Cancellable();
	let saveId = 0;

	const header = new St.BoxLayout({...HORIZONTAL, style_class: 'mak-notes-header'});
	header.add_child(new St.Icon({
		icon_name: 'accessories-text-editor-symbolic', icon_size: 15,
		style: `color: ${theme.accent};`, y_align: Clutter.ActorAlign.CENTER,
	}));
	header.add_child(new St.Label({
		text: 'Notes', style_class: 'mak-notes-title',
		style: `color: ${theme.accent};`, y_align: Clutter.ActorAlign.CENTER,
	}));
	body.add_child(header);

	const entry = new St.Entry({
		style_class: 'mak-notes-entry',
		style: `color: ${theme.text}; caret-color: ${theme.accent}; selection-background-color: ${theme.accent};`,
		hint_text: 'Write something…',
		can_focus: !editMode,
		reactive: !editMode,
		x_expand: true,
		y_expand: false,
		y_align: Clutter.ActorAlign.START,
	});
	const text = entry.clutter_text;
	entry.hint_actor?.set_style(`color: ${theme.muted};`);
	text.set_single_line_mode(false);
	text.set_activatable(false);
	text.set_line_wrap(true);
	text.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR);
	body.add_child(entry);
	// The empty area under the text also starts typing.
	const filler = new St.Widget({reactive: !editMode, x_expand: true, y_expand: true});
	if (!editMode) {
		filler.connectObject('button-press-event', () => {
			global.stage.set_key_focus(text);
			text.set_cursor_position(-1);
			return Clutter.EVENT_STOP;
		}, entry);
	};
	body.add_child(filler);

	const save = () => {
		saveId = 0;
		saveJsonToFile(file, {text: entry.text});
		return GLib.SOURCE_REMOVE;
	};
	let loaded = false;
	loadJsonFromFileAsync(file, data => {
		if (typeof data?.text === 'string') entry.text = data.text;
		loaded = true;
	}, cancellable);

	text.connectObject('text-changed', () => {
		if (!loaded) return;
		if (saveId) GLib.Source.remove(saveId);
		saveId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, save);
	}, entry);
	text.connectObject('key-press-event', (_actor, event) => {
		if (event.get_key_symbol() === Clutter.KEY_Escape) {
			global.stage.set_key_focus(null);
			return Clutter.EVENT_STOP;
		};
		return Clutter.EVENT_PROPAGATE;
	}, entry);
	if (!editMode) {
		entry.connectObject('button-press-event', () => {
			global.stage.set_key_focus(text);
			return Clutter.EVENT_PROPAGATE;
		}, entry);
	};

	body.connectObject('destroy', () => {
		cancellable.cancel();
		if (saveId) {
			GLib.Source.remove(saveId);
			save();
		};
		if (global.stage.get_key_focus() === text) global.stage.set_key_focus(null);
	}, body);
};
