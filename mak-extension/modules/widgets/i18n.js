// SPDX-License-Identifier: GPL-3.0-or-later
// mak ships no translations for the vendored widgets: identity gettext.
export const gettext = s => s;
export const ngettext = (s, p, n) => (n === 1 ? s : p);
