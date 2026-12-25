// SPDX-License-Identifier: GPL-3.0-or-later
// mak: rounded masks via mak's CornerEffect (modules/blur/bms/effects/corner.js)
// instead of the upstream private shader.
import St from 'gi://St';
import {CornerEffect} from '../../blur/bms/effects/corner.js';

const EFFECT_NAME = 'mak-widgets-corners';

export function clipRounded(actor, radius, inset = 0) {
	let effect;
	try {
		effect = new CornerEffect({radius: Math.max(0, radius - inset)});
	} catch (error) {
		console.warn('[Mak Widgets] corner mask unavailable:', error);
		return null;
	};
	actor.remove_effect_by_name(EFFECT_NAME);
	actor.add_effect_with_name(EFFECT_NAME, effect);
	const sync = () => {
		try {
			effect.width = Math.max(1, actor.width);
			effect.height = Math.max(1, actor.height);
		} catch (error) {};
	};
	actor.connectObject('notify::width', sync, 'notify::height', sync, 'destroy', () => {
		try { St.ThemeContext.get_for_stage(global.stage).disconnectObject(effect); } catch (error) {};
	}, effect);
	sync();
	return effect;
};
