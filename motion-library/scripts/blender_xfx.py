# Shared finishing helpers for the xfilm scenes.
#  sweep(mat, f0, f1):   gradient sweep reveal on a text material (left -> right, X-blue leading edge settling to white)
#  retime(scene, k):     compress the whole scene in time by k (all keyframes, frame_end, image sequences) so scenes sit on the beat
import bpy, os, re

BLUE = (0.012, 0.33, 0.87, 1)


def _channelbags(action):
    for layer in getattr(action, 'layers', []):
        for strip in layer.strips:
            for cb in getattr(strip, 'channelbags', []):
                yield cb


def sweep(mat, f0, f1, edge=0.12):
    """alpha *= reveal(u); colour picks up X blue in a band just behind the leading edge."""
    nt = mat.node_tree
    tex = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
    em = next(n for n in nt.nodes if n.type == 'EMISSION')
    mixs = next(n for n in nt.nodes if n.type == 'MIX_SHADER')
    uv = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(uv.outputs['UV'], sep.inputs[0])
    sv = nt.nodes.new('ShaderNodeValue'); sv.name = 'SWEEP'
    # reveal = clamp((sweep - u) / edge)
    d = nt.nodes.new('ShaderNodeMath'); d.operation = 'SUBTRACT'; nt.links.new(sv.outputs[0], d.inputs[0]); nt.links.new(sep.outputs[0], d.inputs[1])
    r = nt.nodes.new('ShaderNodeMath'); r.operation = 'DIVIDE'; r.use_clamp = True; nt.links.new(d.outputs[0], r.inputs[0]); r.inputs[1].default_value = edge
    # blue band: 1 - clamp(|d - edge| / edge)
    b1 = nt.nodes.new('ShaderNodeMath'); b1.operation = 'SUBTRACT'; nt.links.new(d.outputs[0], b1.inputs[0]); b1.inputs[1].default_value = edge
    b2 = nt.nodes.new('ShaderNodeMath'); b2.operation = 'ABSOLUTE'; nt.links.new(b1.outputs[0], b2.inputs[0])
    b3 = nt.nodes.new('ShaderNodeMath'); b3.operation = 'DIVIDE'; nt.links.new(b2.outputs[0], b3.inputs[0]); b3.inputs[1].default_value = edge * 1.5
    b4 = nt.nodes.new('ShaderNodeMath'); b4.operation = 'SUBTRACT'; b4.use_clamp = True; b4.inputs[0].default_value = 1.0; nt.links.new(b3.outputs[0], b4.inputs[1])
    cm = nt.nodes.new('ShaderNodeMix'); cm.data_type = 'RGBA'
    sF = next(i for i in cm.inputs if i.identifier == 'Factor_Float'); sA = next(i for i in cm.inputs if i.identifier == 'A_Color')
    sB = next(i for i in cm.inputs if i.identifier == 'B_Color'); sR = next(o for o in cm.outputs if o.identifier == 'Result_Color')
    nt.links.new(tex.outputs['Color'], sA); sB.default_value = BLUE; nt.links.new(b4.outputs[0], sF); nt.links.new(sR, em.inputs['Color'])
    # alpha chain: existing mix factor * reveal
    src = mixs.inputs[0].links[0].from_socket if mixs.inputs[0].is_linked else None
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    if src: nt.links.new(src, mul.inputs[0])
    else: mul.inputs[0].default_value = mixs.inputs[0].default_value
    nt.links.new(r.outputs[0], mul.inputs[1]); nt.links.new(mul.outputs[0], mixs.inputs[0])
    for f, v in ((f0, -edge), (f1, 1.0 + 2.5 * edge)):
        sv.outputs[0].default_value = v; sv.outputs[0].keyframe_insert('default_value', frame=f)


def retime(sc, k, workdir='/tmp/xfilm_seq'):
    """Compress time by factor k (<1 = faster). Scales every keyframe in every action, the frame range,
    and rebuilds image sequences as remapped symlink folders so they stay in sync with the keys."""
    if abs(k - 1) < 1e-6: return
    m = lambda f: 1 + (f - 1) * k
    for act in bpy.data.actions:
        for cb in _channelbags(act):
            for fc in cb.fcurves:
                for kp in fc.keyframe_points:
                    kp.co.x = m(kp.co.x); kp.handle_left.x = m(kp.handle_left.x); kp.handle_right.x = m(kp.handle_right.x)
        for fc in getattr(act, 'fcurves', []) or []:
            for kp in fc.keyframe_points:
                kp.co.x = m(kp.co.x); kp.handle_left.x = m(kp.handle_left.x); kp.handle_right.x = m(kp.handle_right.x)
    old_end = sc.frame_end; sc.frame_end = int(round(m(old_end)))
    os.makedirs(workdir, exist_ok=True)
    done = {}
    for mat in bpy.data.materials:
        if not mat.node_tree: continue
        for n in mat.node_tree.nodes:
            if n.type != 'TEX_IMAGE' or not n.image or n.image.source != 'SEQUENCE': continue
            img = n.image; key = img.filepath
            if key not in done:
                path = bpy.path.abspath(img.filepath); d, fn = os.path.split(path)
                mm = re.match(r'(.*?)(\d+)(\.\w+)$', fn); pre, num, ext = mm.group(1), mm.group(2), mm.group(3); w = len(num)
                files = sorted(f for f in os.listdir(d) if f.startswith(pre) and f.endswith(ext))
                nd = os.path.join(workdir, f'{os.path.basename(d)}_{pre}{abs(hash(d)) % 10000}')
                os.makedirs(nd, exist_ok=True)
                src_frames = len(files); new_frames = max(1, int(round(src_frames * k)))
                for i in range(1, new_frames + 1):
                    si = min(src_frames, int(round(1 + (i - 1) / k)))
                    dst = os.path.join(nd, f'{pre}{i:0{w}d}{ext}')
                    if os.path.lexists(dst): os.remove(dst)
                    os.symlink(os.path.join(d, files[si - 1]), dst)
                done[key] = (os.path.join(nd, f'{pre}{1:0{w}d}{ext}'), new_frames)
            newp, nf = done[key]
            img.filepath = newp; img.reload()
            n.image_user.frame_duration = nf
            n.image_user.frame_start = int(round(m(n.image_user.frame_start)))
    print('RETIME', k, old_end, '->', sc.frame_end)
