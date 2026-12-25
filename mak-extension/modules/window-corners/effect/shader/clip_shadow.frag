// Clip shadows to avoid showing them behind the window contents.
// The shadow actor paints a white box (the window's footprint) over its box-shadow; cut
// the white away and keep the shadow. Colours are premultiplied, so judge whiteness on
// the unpremultiplied colour: a black shadow keeps its alpha as is (multiplying by alpha
// again, as before, squared it and left every shadow almost invisible).
void main() {
    vec4 color = cogl_color_out;
    float gray = (color.r + color.g + color.b) / 3.0;
    float lum = color.a > 0.001 ? gray / color.a : 0.0;
    // Any trace of the white box (its antialiased edge blends white into the shadow) goes:
    // a pure shadow pixel is black, so even a little lightness means box.
    cogl_color_out = color * (1.0 - smoothstep(0.03, 0.2, lum));
}
