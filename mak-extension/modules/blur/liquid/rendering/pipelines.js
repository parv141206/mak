import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import { splitShader } from './shaderSource.js';
import { uniformDeclarations } from '../shellVersion.js';

// Shared across every glass: shader sources are read once, and each snippet is built once.
// Cogl caches linked GL programs by snippet, so reusing the same Snippet objects means a
// new menu/notification/OSD glass reuses the compiled program instead of recompiling
// glass.frag (which stalled the compositor ~280ms per surface).
const _sources = new Map();
const _snippets = new Map();

function _snippet(key, make) {
    let sn = _snippets.get(key);
    if (!sn) {
        sn = make();
        _snippets.set(key, sn);
    }
    return sn;
}

export function clearShaderCache() {
    _sources.clear();
    _snippets.clear();
}

export class ShaderPipelines {
    _logger;
    _shapeTexture;

    // `shapeTexture`: the composite takes the glass's outline from a distance
    // field on layer 2 (glass text) instead of the rounded rect.
    constructor(_logger, _shapeTexture = false) {
        this._logger = _logger;
        this._shapeTexture = _shapeTexture;
    }

    async load(extensionPath, cancellable = null) {
        if (!extensionPath) return;
        let basePath = extensionPath;
        const testFile = Gio.File.new_for_path(basePath + '/shaders/glass.frag');
        if (!testFile.query_exists(null)) {
            const nested = Gio.File.new_for_path(basePath + '/modules/blur/liquid/shaders/glass.frag');
            if (nested.query_exists(null)) {
                basePath = basePath + '/modules/blur/liquid';
            }
        }
        const cached = _sources.get(basePath);
        if (cached) {
            ({ down: this._downsampleSource, up: this._upsampleSource, glass: this._glassSource } = cached);
            return;
        }
        const down = await this._readFileAsync(basePath + '/shaders/downsample.frag', cancellable);
        const up = await this._readFileAsync(basePath + '/shaders/upsample.frag', cancellable);
        const glass = await this._readFileAsync(basePath + '/shaders/glass.frag', cancellable);
        _sources.set(basePath, { down, up, glass });
        this._downsampleSource = down;
        this._upsampleSource = up;
        this._glassSource = glass;
    }

    clear() {
        this.downsample = null;
        this.upsample = null;
        this.composite = null;
        this.passthrough = null;
        this.boxDown = null;
    }

    // Compiled once and reused across frames. downsample/upsample are Dual Kawase.
    downsample = null;
    upsample = null;
    composite = null;
    // A plain one-fetch copy with a UV remap, for the Gaussian's half-res
    // pre-pass. No snippet: Cogl's default combine modulates the
    // texture by the pipeline colour, which is opaque white.
    passthrough = null;
    // A 4x4 box filter, the first pass when glass-blur-downscale is 4.
    boxDown = null;
    _downsampleSource = null;
    _upsampleSource = null;
    _glassSource = null;

    // load_contents_finish() throws a GError when the file cannot be read.
    _readFileAsync(path, cancellable) {
        return new Promise((resolve, reject) => {
            const file = Gio.File.new_for_path(path);
            file.load_contents_async(cancellable, (_, res) => {
                try {
                    const [ok, bytes] = file.load_contents_finish(res);
                    if (!ok) {
                        reject(new Error(`load_contents_finish returned false for ${path}`));
                    }
                    else {
                        resolve(new TextDecoder('utf-8').decode(bytes));
                    }
                }
                catch (e) {
                    reject(e);
                }
            });
        });
    }

    /**
     * Compiles the pipelines. Runs on the first frame, once a Cogl context
     * exists; call clear() first to recompile.
     */
    initialize(ctx) {
        this.downsample = Cogl.Pipeline.new(ctx);
        configureSamplerLayer(this.downsample, 0);
        if (this._downsampleSource) {
            this.downsample.add_snippet(_snippet('down', () => {
                const downSnippet = splitShader(this._downsampleSource, message => this._logger?.warn(message));
                const s = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, uniformDeclarations(downSnippet.decl), null);
                s.set_replace(downSnippet.body);
                return s;
            }));
        }
        this.upsample = Cogl.Pipeline.new(ctx);
        configureSamplerLayer(this.upsample, 0);
        if (this._upsampleSource) {
            this.upsample.add_snippet(_snippet('up', () => {
                const upSnippet = splitShader(this._upsampleSource, message => this._logger?.warn(message));
                const s = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, uniformDeclarations(upSnippet.decl), null);
                s.set_replace(upSnippet.body);
                return s;
            }));
        }
        this.passthrough = Cogl.Pipeline.new(ctx);
        configureSamplerLayer(this.passthrough, 0);
        // For a 4x reduction a single bilinear fetch covers only the inner 2x2 of
        // each 4x4 block and aliases. These four taps land on source texel
        // corners, so each fetch averages one 2x2 quadrant and together they
        // weigh the whole block equally.
        this.boxDown = Cogl.Pipeline.new(ctx);
        configureSamplerLayer(this.boxDown, 0);
        this.boxDown.add_snippet(_snippet('box', () => {
            const boxSnip = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, uniformDeclarations('uniform vec2 inv_size;\n'), null);
            boxSnip.set_replace('vec2 uv = cogl_tex_coord_in[0].st;\n' +
                'vec4 c  = texture2D(cogl_sampler0, uv + vec2( 1.0,  1.0) * inv_size);\n' +
                'c += texture2D(cogl_sampler0, uv + vec2( 1.0, -1.0) * inv_size);\n' +
                'c += texture2D(cogl_sampler0, uv + vec2(-1.0,  1.0) * inv_size);\n' +
                'c += texture2D(cogl_sampler0, uv + vec2(-1.0, -1.0) * inv_size);\n' +
                'cogl_color_out = c * 0.25;\n');
            return boxSnip;
        }));
        // The Gaussian pipelines depend on the blur radius and are compiled by
        // BlurRenderer when needed.
        this.composite = Cogl.Pipeline.new(ctx);
        configureSamplerLayer(this.composite, 0);
        if (this._shapeTexture)
            configureSamplerLayer(this.composite, SHAPE_LAYER);
        // Premultiplied-alpha "over", as ShaderEffect blends by default.
        this.composite.set_blend('RGBA = ADD(SRC_COLOR, DST_COLOR * (1 - SRC_COLOR[A]))');
        this._loadCompositeShader();
    }

    /**
     * Adds glass.frag to the composite pipeline. The shader uses ShaderEffect's
     * "cogl_sampler", which becomes "cogl_sampler0", the name Cogl declares for
     * layer 0 in a fragment snippet; the shader's own declaration is dropped.
     */
    _loadCompositeShader() {
        if (!this.composite || !this._glassSource)
            return;
        this.composite.add_snippet(_snippet(this._shapeTexture ? 'glass-shape' : 'glass', () => {
            let { decl, body } = splitShader(this._glassSource, message => this._logger?.warn(message));
            decl = decl.replace(/uniform\s+sampler2D\s+cogl_sampler\d*\s*;[^\n]*/g, '');
            body = body.replace(/\bcogl_sampler\b/g, 'cogl_sampler0');
            if (this._shapeTexture)
                decl = `#define LG_SHAPE_TEXTURE 1\n${decl}`;
            const snippet = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, uniformDeclarations(decl), null);
            snippet.set_replace(body);
            return snippet;
        }));
    }
}

// The composite's layer for the distance field of a shape-texture glass.
export const SHAPE_LAYER = 2;

// Bilinear filtering and clamp-to-edge on one layer.
export function configureSamplerLayer(pipeline, layer) {
    pipeline.set_layer_wrap_mode(layer, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
    pipeline.set_layer_filters(layer, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
}
