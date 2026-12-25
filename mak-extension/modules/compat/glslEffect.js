// SPDX-License-Identifier: GPL-3.0-or-later
// Shell.GLSLEffect was removed in GNOME 51 in favour of snippet-based Clutter.ShaderEffect.
// This keeps the old API (vfunc_build_pipeline + add_glsl_snippet, get_uniform_location,
// set_uniform_float) so the window-corner and blur effects run on both.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

// Subclasses implement _buildPipeline() (not vfunc_build_pipeline, which GJS would reject on
// GNOME 51 where the vfunc no longer exists).
let Impl;

if (Shell.GLSLEffect) {
    Impl = GObject.registerClass({
        GTypeName: 'MakGLSLEffectLegacy',
    }, class MakGLSLEffectLegacy extends Shell.GLSLEffect {
        vfunc_build_pipeline() {
            this._buildPipeline?.();
        }
    });
} else {
    Impl = GObject.registerClass({
        GTypeName: 'MakGLSLEffectCompat',
    }, class MakGLSLEffectCompat extends Clutter.ShaderEffect {
        add_glsl_snippet(hook, declarations, code, isReplace) {
            this._makSnippet = {hook, declarations, code, isReplace};
        }

        // Called once per subclass (mutter caches the snippet per GType).
        vfunc_get_static_snippet() {
            this._makSnippet = null;
            this._buildPipeline?.();
            const s = this._makSnippet ??
                {hook: Cogl.SnippetHook.FRAGMENT, declarations: '', code: '', isReplace: false};
            let snippet;
            if (s.isReplace) {
                snippet = Cogl.Snippet.new(s.hook, s.declarations, null);
                snippet.set_replace(s.code);
            } else {
                snippet = Cogl.Snippet.new(s.hook, s.declarations, s.code);
            }
            return snippet;
        }

        // Uniforms are addressed by name on Clutter.ShaderEffect.
        get_uniform_location(name) {
            return name;
        }
    });
}

export const GLSLEffect = Impl;
