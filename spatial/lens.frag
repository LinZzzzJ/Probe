#version 440
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 extent;
    float radius;
    float night;
};
layout(binding = 1) uniform sampler2D source;

void main() {
    vec2 p = (uv - 0.5) * extent;
    vec2 edge = abs(p) - extent * .5 + radius;
    vec2 n = max(edge, vec2(0));
    float d = length(n) + min(max(edge.x, edge.y), 0.) - radius;
    float rim = smoothstep(-10., 0., d);
    vec2 offset = sign(p) * n / radius;
    vec2 sampleAt = uv - offset * rim * 6. / extent;
    vec3 light = vec3(0.);
    // Nine taps on a reduced-resolution copy of the scene, never on sibling controls.
    for (int x=-1; x<=1; x++)
        for (int y=-1; y<=1; y++)
            light += texture(source, sampleAt + vec2(x,y) * 8. / extent).rgb / 9.;
    vec3 tint = mix(vec3(.994,.997,1.),vec3(.075,.091,.123),night);
    vec3 color = mix(light,tint,.79);
    color += (.052 - uv.y*.058) + rim*.026;
    color += smoothstep(-1.6,-.35,d) * (.11 + .12 * abs(dot(offset,vec2(.45,.75))));
    fragColor = vec4(color, 1.) * (1.-smoothstep(-.9,.1,d)) * qt_Opacity;
}
