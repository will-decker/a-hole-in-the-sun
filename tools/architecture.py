"""Build the six casting masters for A Hole in the Sun. Blender 5.2.
Run with Blender --background --factory-startup --python-exit-code 1 --python tools/architecture.py
Authoring dimensions below are in meters in the +Y-up, +Z-forward basin frame.
Exports are at their assembly pivots. The saved .blend spaces them out for editing.
"""
import bpy
import bmesh
import json
import math
import struct
from math import atan2, sin, cos, pi, sqrt
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GLB = ROOT / 'public/architecture.glb'
BLEND = ROOT / 'art/architecture.blend'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.name = 'Basin  /  concrete castings'
scene.unit_settings.system = 'METRIC'
kit = bpy.data.collections.new('Castings')
scene.collection.children.link(kit)
cast = bpy.data.materials.new('Portland  /  local occlusion')
cast.use_nodes = True
bsdf = cast.node_tree.nodes.get('Principled BSDF')
vs = cast.node_tree.nodes.new('ShaderNodeVertexColor')
vs.layer_name = 'Ambient'
vs.location = (-400, 200)
cast.node_tree.links.new(vs.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.79
cast.diffuse_color = (.59, .54, .48, 1)
pieces = {}


def xyz(x, y, z):
    return (x, -z, y)


def bake(mesh):
    """Cosine-weighted, distance-limited visibility. Keep dynamic contact separate."""
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                                [p.vertices[:] for p in mesh.polygons])
    colors = mesh.color_attributes.new(name='Ambient', type='FLOAT_COLOR', domain='CORNER')
    mesh.color_attributes.active_color = colors
    rays = 64
    hemisphere = []
    for i in range(rays):
        t = (i + 0.5) / rays
        a = i * pi * (3 - sqrt(5))
        hemisphere.append(Vector((cos(a)*sqrt(t), sin(a)*sqrt(t), sqrt(1-t))))
    for f in mesh.polygons:
        frame = f.normal.to_track_quat('Z', 'Y')
        directions = [frame @ n for n in hemisphere]
        for ix in f.loop_indices:
            v = mesh.vertices[mesh.loops[ix].vertex_index]
            p = v.co.lerp(f.center, .006) + f.normal * .0003
            amount = 0.0
            for d in directions:
                hit = tree.ray_cast(p, d, 1.20)[3]
                if hit is not None:
                    amount += 1 - hit/1.20
            shade = max(.085, 1 - 1.12 * amount/rays)
            colors.data[ix].color = (shade, shade, shade, 1)


def part(name, points, faces, bevel, segments=1):
    mesh = bpy.data.meshes.new(name + '  /  mold')
    mesh.from_pydata([xyz(*p) for p in points], [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    edges = [e for e in bm.edges if e.calc_face_angle() > 0.80]
    if name == 'Wedge':
        # The annulus has manually profiled blind tie holes. Don't cut those twice.
        edges = [e for e in edges if e.calc_length() > .10]
    bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segments, profile=.5,
                    affect='EDGES', clamp_overlap=True, loop_slide=True)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    # The stair stringer polygon contains collinear inner corners. Resolve the cap
    # before export so an ear-clipping fallback cannot introduce zero-area triangles.
    if name == 'Stair':
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4],
                              ngon_method='BEAUTY')
    bm.normal_update()
    assert all(e.is_manifold and e.is_contiguous for e in bm.edges), name
    assert bm.calc_volume(signed=True) > 0
    assert all(f.calc_area() > 1e-8 for f in bm.faces)
    if name == 'Wedge':
        # Smooth just the two cylindrical faces between axial joints.
        for f in bm.faces:
            x,y,z = f.calc_center_median()
            radius = math.hypot(x, z)
            if (radius < 10.608 or radius > 12.791) and abs(f.normal.y) < .001:
                f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    bake(mesh)
    ob = bpy.data.objects.new(name, mesh)
    kit.objects.link(ob)
    mesh.materials.append(cast)
    pieces[name] = ob


# 32 radial joints on an 11.70 m pitch radius. Caps have real flared bolt recesses.
verts = []
faces = []
def point(v):
    verts.append(v)
    return len(verts) - 1


def web(a, b):
    for i in range(len(a)):
        faces.append([a[i-1], a[i], b[i], b[i-1]])


def polar(i, j, z):
    radius = 10.6 + i*.55
    angle = (j-4) * pi/128
    return (radius*cos(angle), radius*sin(angle), z)


perimeters = []
for sign in [1, -1]:
    panel = {}
    z = sign * 1.15
    for i in range(5):
        for j in range(9):
            if not (i%2 and j in [1,7]):
                panel[i,j] = point(polar(i,j,z))
    for i in (0,2):
        for j in (0,2,4,6):
            if j in (2,4):
                for a in (i,i+1):
                    for b in (j,j+1):
                        faces.append([panel[a,b], panel[a+1,b], panel[a+1,b+1], panel[a,b+1]])
                continue
            x, y, _ = polar(i+1, j+1, z)
            outer = [panel[i+a,j+b] for a,b in [(2,1),(2,2),(1,2),(0,2),(0,1),(0,0),(1,0),(2,0)]]
            for r, drop in [(.049, 0), (.036, .011), (.032, .073)]:
                circle = []
                for k in range(8):
                    theta = k*pi/4 + (j-3)*pi/128
                    circle.append(point((x+r*cos(theta), y+r*sin(theta), z-sign*drop)))
                web(outer, circle)
                outer = circle
            faces.append(outer)
    perimeters.append([panel[i,0] for i in range(4)] + [panel[4,j] for j in range(8)]
                      + [panel[4-i,8] for i in range(4)] + [panel[0,8-j] for j in range(8)])
web(*perimeters)
part('Wedge', verts, faces, .022, 2)


def extrude(name, profile, transform, bevel, segments=1):
    n = len(profile)
    points = [transform(x,y,k) for k in (0,1) for (x,y) in profile]
    polygons = [list(range(n)), list(range(n, n*2))]
    for i in range(n):
        j = (i+1)%n
        polygons.append([i,j,n+j,n+i])
    part(name, points, polygons, bevel, segments)


# Splayed outer wall, tapered sunward cheek and recessed inner seat.
# The ridge stays close to the bearing where the ring enters the water.
foot=[(6.08,-.6,.72),(15.74,-.6,.86),(15.74,-.6,1.72),
      (11.72,-.6,2.16),(11.59,-.6,2.16),(10.48,-.6,1.34),(6.08,-.6,1.12)]
crown=[(11.15,5.22,.86),(11.83,5.22,.86),(11.83,5.22,1.72),
       (11.51,5.22,2.16),(11.38,5.22,2.16),(11.24,5.22,1.34),(11.15,5.22,1.12)]
part('Buttress',foot+crown,[list(range(7)),list(range(7,14))]+
     [[i,(i+1)%7,7+(i+1)%7,7+i] for i in range(7)],.032,2)
extrude('Slab', [(-.925,1), (.925,1), (.925,-1), (-.925,-1)],
        lambda x,z,k: (x,-.48*k,z), .021, 2)

profile = [(0,0)]
for i in range(9):
    profile.extend([(-i*.60,(i+1)*.25), (-(i+1)*.60,(i+1)*.25)])
profile.append((-5.40,0))
extrude('Stair', profile, lambda z,y,k: (-4+8*k,y,z), .019)

# Ten projecting flutes, sheared at their arrises and tied into a single back plate.
profile = [(-4,-1.4),(-4,-.40)]
for i in range(10):
    x = -4+i*.8
    profile.extend([(x+.255,-.40),(x+.305,0),(x+.495,0),(x+.545,-.40)])
profile.extend([(4,-.40),(4,-1.4)])
extrude('Wall', profile, lambda x,z,k: (x,7.50*k,z), .022)

# Square tide marker with splayed foot, shoulder and recessed gauge lines.
verts = []
faces = []
last = None
heights = [(0,.175),(.48,.175),(.55,.155)]
for mark in range(6):
    y = .70+.20*mark
    heights.extend([(y,.155),(y+.008,.144),(y+.023,.144),(y+.031,.155)])
heights.extend([(1.92,.155),(1.96,.13),(2,.026)])
for y,r in heights:
    cut = .09*r
    loop = [point((x,y,z)) for x,z in [(-r+cut,-r),(r-cut,-r),(r,-r+cut),(r,r-cut),
                                        (r-cut,r),(-r+cut,r),(-r,r-cut),(-r,-r+cut)]]
    if last:
        web(last, loop)
    else:
        faces.append(loop)
    last = loop
faces.append(last)
part('Post', verts, faces, .0015)

bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(GLB), export_format='GLB', export_yup=True,
                          export_vertex_color='ACTIVE', export_animations=False,
                          export_normals=True, export_texcoords=False)

# The GLB is a kit. A pivot transform baked into a node would break direct instancing.
raw = GLB.read_bytes()
length, = struct.unpack_from('<I', raw, 12)
doc = json.loads(raw[20:20+length])
assert {n['name'] for n in doc['nodes']} == set(pieces)
for node in doc['nodes']:
    assert not set(node) & {'matrix','rotation','scale','translation'}
    mesh = doc['meshes'][node['mesh']]
    assert len(mesh['primitives']) == 1
    prim = mesh['primitives'][0]
    attrs = prim['attributes']
    pos = doc['accessors'][attrs['POSITION']]
    assert 'COLOR_0' in attrs and 'NORMAL' in attrs
    print(node['name'], doc['accessors'][prim['indices']]['count']//3, 'triangles',
          'bounds', [[round(v, 4) for v in pos[k]] for k in ('min','max')])

# The .blend is an inspection lineup. Only static meshes go into the production GLB.
for key,offset in {'Wedge':(-27,1.27,-1.1), 'Buttress':(-20,.60,-2.55), 'Slab':(-2.5,.48,-1),
                   'Stair':(3,0,0), 'Wall':(12,0,0), 'Post':(17,0,0)}.items():
    pieces[key].location = xyz(*offset)
rig = bpy.data.collections.new('Studio')
scene.collection.children.link(rig)
def aim(ob, position, target):
    ob.location = xyz(*position)
    ob.rotation_euler = (Vector(xyz(*target)) - ob.location).to_track_quat('-Z','Y').to_euler()
camera = bpy.data.objects.new('Lineup',bpy.data.cameras.new('Survey'))
rig.objects.link(camera)
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 37
aim(camera, (17,14,39),(0,2.5,-1))
scene.camera = camera
scene.render.resolution_x,scene.render.resolution_y = 2200,900
scene.world = bpy.data.worlds.new('Warm ground')
scene.world.color = (.20,.175,.152)
for name,loc,energy,size,color in [('Rake',(-7,15,5),5350,12,(1,.82,.68)),
                                   ('Fill',(14,9,-4),3400,8,(1,.93,.82))]:
    data = bpy.data.lights.new(name,'AREA')
    data.energy, data.size, data.color = energy,size,color
    lamp = bpy.data.objects.new(name,data)
    rig.objects.link(lamp)
    aim(lamp,loc,(0,1,0))
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_perspective = 'CAMERA'
            area.spaces.active.overlay.show_overlays = False
            area.spaces.active.shading.color_type = 'VERTEX'
            area.spaces.active.shading.show_cavity = True
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)
