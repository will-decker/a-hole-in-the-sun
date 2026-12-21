"""Starling remiges and tract system • Blender 5.2 headless
blender -b --factory-startup --python-exit-code 1 --python tools/wings.py
+X forward, +Y outboard (left in Blender), +Z up. Origin = shoulder.
Wing root to wing root spans 0.03 units. The two distal tips span 1.
The spanwise shoulder bend begins at 0.024 from centre and straightens
at 0.123. Extend the covert saddle inside the back, beyond the first bend.
"""
from pathlib import Path
import bpy, bmesh, json, struct
from math import sin, cos, pi, tau, sqrt, exp
from mathutils import Vector, Euler
from mathutils.bvhtree import BVHTree
from random import Random
from functools import lru_cache

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.name = 'Sturnus | Shoulder hinge studies'
objects = bpy.data.collections.new('Royal | Left and right wing masters')
scene.collection.children.link(objects)
rig = bpy.data.collections.new('Studio | ventral and dorsal inspection')
scene.collection.children.link(rig)
material = bpy.data.materials.new('Keratin | eumelanin, champagne margins')
material.use_nodes = True
bsdf = material.node_tree.nodes.get('Principled BSDF')
vcolor = material.node_tree.nodes.new('ShaderNodeVertexColor')
vcolor.layer_name = 'Pigment'
vcolor.location = (-420, 180)
material.node_tree.links.new(vcolor.outputs[0],bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = .47
bsdf.inputs['Metallic'].default_value = .114

@lru_cache(None)
def rgb(value):
    vals = [int(value[i:i+2],16)/255 for i in (0,2,4)]
    return tuple((c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4) for c in vals)

def tint(c,f):
    return tuple(v*f for v in c)
def blend(a,b,f):
    return tuple((1-f)*c+f*d for c,d in zip(a,b))
def sat(t):
    return max(0.,min(1.,t))
def smooth(start,end,t):
    t = sat((t-start)/(end-start))
    return t*t*(3-2*t)
def curve(profile,t):
    if t<=profile[0][0]:
        return profile[0][1]
    for (a,x),(b,y) in zip(profile,profile[1:]):
        if t<=b:
            return x+(y-x)*(t-a)/(b-a)
    return profile[-1][1]

def neck(y):
    # A proximal fold sweeps the leading edge into the side of the neck.
    # Its caudal boundary stays fixed while the propatagium broadens.
    return .0135*(1.-smooth(.026,.081,y))
def front(y):
    return neck(y)+.008*(1.-smooth(.045,.119,y)) + .051 + .052*exp(-((y-.248)/.079)**2) + .007*sin(15*y)-.021*smooth(.298,.39,y)
def axis(x,y):
    # Airfoil twist eases from raised wrist to dropped distal primaries.
    # Lower the base where the axillary tract merges with the pectoral.
    socket=(1-smooth(.02,.128,y))*(.005+.011*(1-smooth(-.108,.016,x)))
    return -socket+.020*sin(y*8.4)-.011*(y/.5)**3 + .094*(x-.03)+.004*cos((x-.002)*21)
def section(y):
    # Shoulder thickness, with a radiused leading edge and narrow cuff.
    f = front(y)
    c = (.124+.026*exp(-((y-.093)/.093)**2))*(1-.975*smooth(.171,.358,y))
    h = (.0178+.005*exp(-((y-.083)/.1)**2))*(1-.97*smooth(.117,.366,y))
    # A rounded muscle bed, widest under the scapulars. It meets the
    # original airfoil at the elbow without collapsing the proximal chord.
    c+=neck(y)+.040*(1.-smooth(.021,.133,y))
    h+=.0172*(1.-smooth(.022,.114,y))
    return f,c,h
def foil(u):
    # NACA four-digit thickness distribution, closed at the back of the
    # folded tract. The finite tail slope keeps the long coverts attached.
    return 10*(.2969*sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4)
def core(x,y):
    f,c,h=section(y)
    u=sat((f-x)/c)
    return h*foil(u)
def link(prev,row):
    for i in range(len(row)):
        faces.append((prev[i-1],prev[i],row[i],row[i-1]))
def close(loop):
    faces.append(tuple(loop))
def add(x,y,z,color,u=-1,v=0):
    # The cuff is inset into each flank. Do not flatten its section at the spine.
    y=max(.014,y)
    # A shallow saddle under the mantle. The inner coverts are laid into
    # the back; only the feather ends emerge toward the elbow. Scale the
    # section together so the camber and neighbouring layers stay ordered.
    if z>.004:
        sink=.365*(1.-smooth(.009,.073,y))+.094*(1.-smooth(.046,.126,y))
        z=.004+(z-.004)*(1.-sink)
    verts.append((x,side*y,z))
    colors.append(color)
    uv.append((u,v))
    return len(verts)-1

def shoulder():
    for j in range(55):
        y=.015+(.125-.015)*j/28 if j<28 else .125+(.358-.125)*(j-28)/26
        f,c,h=section(y)
        row=[]
        for k in range(32):
            a=k*tau/32
            u=.5-.5*cos(a)
            x=f-u*c
            z=axis(x,y)+h*foil(u)*(1 if sin(a)>0 else -1)
            row.append(add(x,y,z,blend(rgb('1F2128'),rgb('1E3032'),.5+.5*sin(a))))
        if j: link(prev,row)
        else: close(row)
        prev=row
    close(row)

# Primary, secondary and tertial centers across the span, ordered from
# the body toward the thumb. Outermost tips narrow and fan individually.
# Each line specifies base xy, tip xy, dimidiate width, bow and vane bias.
quills = [
 (.002,.036,-.158,.052,.022,.000,.02),
 (.012,.057,-.169,.077,.024,.001,.03),
 (.013,.078,-.165,.102,.023,.001,.04),
 (.019,.095,-.155,.131,.022,.004,.06),
 (.024,.117,-.145,.16,.023,.005,.07),
 (.03,.136,-.135,.189,.023,.005,.08),
 (.035,.154,-.131,.216,.023,.006,.10),
 (.039,.172,-.130,.242,.023,.006,.11),
 (.042,.191,-.131,.269,.024,.007,.12),
 (.047,.208,-.136,.297,.025,.008,.135),
 (.05,.219,-.143,.327,.026,.010,.14),
 (.054,.231,-.148,.359,.027,.010,.16),
 (.056,.241,-.148,.395,.026,.011,.18),
 (.059,.251,-.137,.428,.025,.012,.205),
 (.062,.262,-.119,.458,.0238,.013,.22),
 (.064,.271,-.095,.485,.0223,.014,.245),
 (.067,.282,-.065,.500,.0210,.015,.26),
 (.069,.291,-.033,.493,.0205,.016,.29),
 (.069,.301,-.003,.464,.0200,.012,.32),
 (.069,.308,.028,.428,.0175,.008,.31),
 (.068,.315,.052,.387,.0140,.004,.25)]
flightProfile=[(0,.066),(.12,.42),(.28,.72),(.48,.94),(.61,1),(.735,.96),
               (.82,.88),(.89,.735),(.927,.616),(.953,.504),(.977,.36),(.992,.222),(1.,.025)]
coverProfile=[(0,.06),(.18,.55),(.41,.91),(.63,1.),(.77,.92),(.89,.72),
              (.955,.46),(.99,.215),(1.,.033)]

def feather(q,level=0,dorsal=1):
    x0,y0,x1,y1,width,bow,bias=q
    x1+=rng.uniform(-.0016,.0016)
    y1+=rng.uniform(-.0013,.0013)
    dx=x1-x0
    dy=y1-y0
    length=sqrt(dx*dx+dy*dy)
    ox=dy/length
    oy=-dx/length
    primary=smooth(.276,.473,y1)
    cover=level>0
    # Rachis and barbs share a continuous closed section. Both faces carry
    # a feather-local UV chart, u=0.5 along the calamus and v=1 at the tip.
    if not cover:
        times=(0,.075,.155,.23,.31,.39,.47,.53,.59,.65,.71,.75,.79,.83,.87,.90,.927,.953,.972,.983,.992,1.)
        lanes=(-1,-.965,-.588,-.062,-.026,0,.026,.062,.587,.961,1.)
        base=rgb(rng.choice(['26232B','262329','211F26','22232D','292733']))
        amber=rgb(rng.choice(['514139','473732','443631','50403A']))
        border=rgb(rng.choice(['82674D','80644D','705541','76614E']))
        chalk=rgb('746055')
        tipAmt=rng.uniform(.35,.81)*(1-.62*primary)
    elif level==1:
        times=(0,.16,.32,.453,.57,.67,.76,.844,.906,.951,.985,1)
        lanes=(-1,-.91,-.44,-.06,0,.06,.44,.91,1)
    elif level==2:
        times=(0,.24,.46,.67,.79,.88,.94,.978,1)
        lanes=(-1,-.903,-.42,0,.39,.89,1)
    else:
        times=(0,.27,.56,.78,.921,.977,1)
        lanes=(-1,-.73,0,.72,1)
    if cover:
        if dorsal<0:
            base=rgb(rng.choice(['27242A','2C272A','282423','24252A']))
        elif level==1:
            base=rgb(rng.choice(['24232F','20232B','292638','282535']))
        else:
            base=rgb(rng.choice(['1B292D','222E32','1F3131','262939','222739','182727']))
        amber=blend(base,rgb('543D36' if level<=1 else '29283A'),rng.uniform(.12,.33))
        border=rgb(rng.choice(['906F4F','81644E','685446','897258','987656']))
        chalk=rgb('524041')
        tipAmt=rng.uniform(.20,.52)*(1 if level<=1 else .68)
        if level>1 and rng.random()<.33:
            tipAmt*=1.68
    if dorsal<0:
        border=tint(border,.73)
        tipAmt*=.71
    featherLum=rng.uniform(.85,1.115)
    # Feather wear. A fine, displaced barb notch on selected outer vanes.
    notch=rng.choice(range(10,len(times)-3)) if not cover and rng.random()<.73 else -99
    nick=rng.uniform(.045,.138)
    featherTwist=rng.uniform(-.021,.018)
    for j,t in enumerate(times):
        centerX=x0+dx*t+ox*bow*4*t*(1-t)
        centerY=y0+dy*t+oy*bow*4*t*(1-t)
        wide=width*curve(coverProfile if cover else flightProfile,t)
        if not cover: wide*=1-primary*(.09*smooth(.44,.72,t)+.31*smooth(.65,.922,t))
        bank=(.152 if not cover else .081)+featherTwist
        if cover: bank*=dorsal
        upper=rng.uniform(.973,1.029) if j<len(times)-1 else 1
        lower=rng.uniform(.966,1.035) if j<len(times)-1 else 1
        row=[]
        # Roll around one blade, return underneath, share the lateral margins.
        for face,cols in [(1,lanes),(-1,lanes[-2:0:-1])]:
            for l in cols:
                u=abs(l)
                seamed=1-(nick*u**5 if notch==j and l<0 else 0)
                sideWidth=(1-bias)*upper if l>0 else (1+bias)*lower
                across=wide*sideWidth*l*seamed
                # The local shaft tangent rotates along the convex primary.
                rot=4*bow*(1-2*t)/length
                x=centerX+across*(ox-rot*dx/length)
                y=centerY+across*(oy-rot*dy/length)
                z=axis(x,y)
                if cover:
                    rank=(.003,.0049,.0076,.0101,.0126,.0149)[level]
                    # Fuse the base into the muscular cuff but keep the outer
                    # half of each tract raised for overlapping scallops.
                    # Merge the narrow calamus into the airfoil. Suppress residual
                    # spikes where short coverts reach around the leading edge.
                    room=smooth(.004,.052,front(y)-x)
                    relief=(.18+.82*room)*(1-.61*smooth(.258,.353,y))
                    lift=rank*relief*smooth(.0,.58,t)-.0015*(1-smooth(0,.33,t))
                    z+=dorsal*(core(x,y)+lift+.0012*sin(t*pi)-.00036*u*u)
                else:
                    z+=.0012*sin(t*pi)-.00095*u*u*(wide/width)
                z+=bank*across
                # Rounded central spine and thinner, gently cupped vanes.
                shaft=(1-smooth(.0,.066,u))*(1-t**1.32)
                thickness=(.00052 if cover else .00067)*sqrt(max(0.,1-u*u))*(.18+.82*wide/width)
                spine=(.00072 if cover else .00121)*shaft
                z+=face*(thickness+spine)
                col=blend(base,amber,smooth(.32,.97,t)*(.82 if face>0 else .65))
                taper=smooth(.909 if not cover else .90,1,t)
                margin=smooth(.803 if not cover else .862,1,u)*(.38 if l>0 else .17)
                color=blend(col,border,max(margin*(.26+.74*t),taper*tipAmt))
                if level<=1:
                    color=blend(color,chalk,shaft*(.33 if face>0 else .53))
                color=tint(color,featherLum*(.68+.32*smooth(.04,.56,t))*(1.-.20*u*u))
                row.append(add(x,y,z,color,.5+.5*l,t))
        if j: link(prev,row)
        else: close(row)
        prev=row
    close(row)

def coverts(s):
    # Each greater covert follows its own remex. The median tract staggers
    # between them. Lesser coverts tuck toward the wrist in shorter rows.
    for i,q in enumerate(quills):
        x,y,tx,ty,w,bow,bias=q
        d=smooth(.215,.41,ty)
        root=front(y)-.024
        f=.654-.178*d+rng.uniform(-.016,.018)
        feather((root,y-.003,x+(tx-x)*f,y+(ty-y)*f+.004,
                 w*(.786-.13*d),bow*.63,bias*.67),1,s)
    for i in range(len(quills)-1):
        x,y,tx,ty,w,bow,bias=blend(quills[i],quills[i+1],.47)
        f=.373-.094*smooth(.215,.41,ty)+rng.uniform(-.034,.021)
        feather((front(y)-.009,y-.002,x+(tx-x)*f,y+(ty-y)*f+.004,
                 w*.736,bow*.45,bias*.5),2,s)
    for level,n,depth in [(3,24,.079),(4,28,.051),(5,33,.029)]:
        for i in range(n):
            f=i/(n-1)
            y=.033+f*(.305-.005*(level-3))+rng.uniform(-.002,.002)
            taper=smooth(.21,.355,y)
            start=front(y)-.009
            w=(.0125-.00181*(level-3))*(1-.32*taper)
            stop=y+.015*taper+.006*(1-f)+.004*(level-3)+rng.uniform(-.003,.003)
            end=front(stop)-depth*(1-.59*taper)*rng.uniform(.88,1.085)
            feather((start-.002,y,end,stop,w,.002,.06),level,s)
    # Raised thumb and the three alular pennons.
    for i in range(3):
        feather((.081-.004*i,.221-.006*i,.082-.011*i,.322-.004*i,.009,.009,.22),4,s)

def edge_mantle():
    # Wrap small spanwise pennons around the wrist fairing, including its
    # forward-facing edge. Angle parametrization keeps the feathers curved
    # as they roll over the narrow nose of the cross section.
    for a0,level,count in [(-.6,0,30),(.60,0,30),(0,1,34)]:
        for i in range(count):
            f=i/(count-1)
            y0=.016+.293*f+rng.uniform(-.001,.001)
            length=rng.uniform(.022,.033)*(1-.32*smooth(.20,.32,y0))
            angle=a0+rng.uniform(-.055,.055)
            pitch=(.074 if a0>=0 else -.074)+rng.uniform(-.06,.06)
            tone=rgb(rng.choice(['1B2C2F','1C2931','222B34','2A2633','1B2A29','1E2632']))
            tip=rgb(rng.choice(['5E4939','715642','464050','62483C']))
            bright=rng.uniform(.05,.21)
            for j,t in enumerate((0,.23,.48,.68,.84,.951,1)):
                row=[]
                y=y0+t*length
                f,c,h=section(y)
                width=curve(coverProfile,t)*(.521 if level else .46)
                for face,cols in [(1,(-1,-.43,0,.43,1)),(-1,(.43,0,-.43))]:
                    for l in cols:
                        a=angle+pitch*t+l*width
                        u=.5-.5*cos(a)
                        lift=(.0034+.00092*level-.00031*l*l)*(.28+.72*smooth(.1,.86,t))
                        loft=(lift-.00086+face*.00019*(1-l*l))*(1-.28*smooth(.22,.35,y))
                        x=f-u*c+loft*cos(a)
                        z=axis(x,y)+h*foil(u)*(1 if a>0 else -1)+loft*sin(a)
                        color=blend(tone,tip,bright*smooth(.77,1,t))
                        row.append(add(x,y,z,color,.5+.5*l,t))
                if j: link(prev,row)
                else: close(row)
                prev=row
            close(row)

def saddle(dorsal):
    # Imbricated short mantle coverts. Long lanceolate scapulars lie
    # across the inner secondaries. The lower axillaries fan from the
    # pectoral in the opposite direction. Root and web use the same span
    # parameter, so each layer shares the arc of the shoulder in flight.
    local=Random(84412+side+15*dorsal)
    pal=('182C31','1F2F39','25323C','1C292F','212937') if dorsal>0 else (
        '252332','211C27','282430','201F2B','242331')
    lines=[(.143,.131,.0145,.0076),(.114,.118,.012,.0126),
           (.084,.105,.0104,.0154),(.055,.095,.0084,.017),
           (.031,.084,.0065,.0184)]
    if dorsal>0:
        lines.extend([(.071,.086,.00675,.0208),(.043,.074,.0056,.0227)])
    for j,(length,span,half,thick) in enumerate(lines):
        n=[8,9,10,11,12,12,13][j]
        for i in range(n):
            f=(i+.34*local.random())/n
            start=.034+.004*j+.008*f+local.uniform(-.004,.004)
            if j>=5:start=.039+.009*(j-5)+local.uniform(-.006,.004)
            stop=start-length*(1.-.27*f)*local.uniform(.92,1.08)
            y0=.017+f*(span-.047)
            y1=.043+f*(span-.042)+local.uniform(-.0045,.0045)
            if j>=5:
                y0=.015+.038*f
                y1=.030+(span-.03)*f+local.uniform(-.003,.003)
            shade=rgb(local.choice(pal));tip=rgb(local.choice(['55433C','4D433F','4B3A35']))
            shine=local.uniform(.78,1.08)
            rake=local.uniform(-.16,.13)
            for idx,t in enumerate((0.,.19,.41,.59,.71,.826,.91,.971,1.)):
                width=half*curve(coverProfile,t)*(1.-.19*t)*(1.-(.46 if j>=5 else .12)*smooth(.62,1.,t))
                row=[]
                for face,lanes in [(1,(-1,-.75,-.19,0,.19,.75,1)),(-1,(.75,.19,0,-.19,-.75))]:
                    for u in lanes:
                        x=start+(stop-start)*t+.21*width*u
                        y=y0+(y1-y0)*t+width*u+.0025*sin(t*pi)
                        crown=axis(x,y)+dorsal*core(x,y)
                        # Blend into the distal coverts. The narrow row at
                        # the leading edge wraps down into the shoulder.
                        rim=smooth(.004,.032,front(y)-x)
                        rise=(1.-.78*smooth(.078,.138,y))
                        depth=(thick*(.66+.34*rise)+.0017*sin(pi*t))*(1.-.66*smooth(.6,1.,f))
                        lift=(depth*smooth(.0,.49,t)-.003*(1.-smooth(.0,.46,t)))*rim
                        lift+=.00029*(1.-u*u)+rake*width*u
                        z=crown+dorsal*lift+face*(.00021+.00028*(1.-abs(u)))*(1.-u*u)
                        color=tint(shade,shine*(.57+.52*t)*(1.-.14*u*u))
                        color=blend(color,tip,.38*smooth(.86,1.,t)+.085*u*u)
                        row.append(add(x,y,z,color,.5+.5*u,t))
                if idx: link(prev,row)
                else: close(row)
                prev=row
            close(row)

def collar():
    # Short tracts flowing diagonally from the mantle over the leading
    # edge of the shoulder. Round the cuff, never end it in a straight line.
    local=Random(3450+side)
    for k in range(3):
        for i in range(19):
            phi=(i-9)*.121+local.uniform(-.022,.022)
            start=.039-.008*k+local.uniform(-.002,.002)
            length=.033-.002*k+local.uniform(-.004,.004)
            slope=.118*phi+local.uniform(-.044,.043)
            brightness=local.uniform(.88,1.08)
            base=rgb(local.choice(['1A2737','16292C','242635','1B3235','222632']))
            for j,t in enumerate((0.,.21,.46,.67,.84,.95,1.)):
                row=[]
                width=.144*curve(coverProfile,t)*(1.-.26*t)
                for face,lanes in [(1,(-1,-.72,0,.72,1)),(-1,(.72,0,-.72))]:
                    for u in lanes:
                        y=start+length*t-.0027*u*width
                        a=phi+slope*t+u*width
                        f,c,h=section(y)
                        lift=(.0042+.0014*k+.0046*abs(a))*(1.-.29*smooth(.046,.078,y))
                        lift=lift*smooth(.025,.56,t)-.00032*u*u+face*.000165*(1.-u*u)
                        p=.5-.5*cos(a)
                        x=f-c*p+lift*cos(a)
                        z=axis(x,y)+(1 if a>0 else -1)*h*foil(p)+lift*sin(a)
                        col=tint(base,brightness*(.7+.39*t)*(1.-.23*u*u))
                        col=blend(col,rgb('554439'),.18*smooth(.78,1.,t))
                        row.append(add(x,y,z,col,.5+.5*u,t))
                if j:link(prev,row)
                else:close(row)
                prev=row
            close(row)

def bake(label):
    mesh=bpy.data.meshes.new(label)
    scale=.5/max(abs(p[1]) for p in verts)
    mesh.from_pydata([(x,y*scale,z) for x,y,z in verts],[],faces)
    assert not mesh.validate()
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    assert all(e.is_manifold and e.is_contiguous for e in bm.edges)
    bm.to_mesh(mesh)
    bm.free()
    for f in mesh.polygons: f.use_smooth=True
    mesh.update()
    mesh.calc_loop_triangles()
    assert all(tri.area>0. for tri in mesh.loop_triangles), 'Collapsed feather triangle'
    print(label,'vertices',len(verts),'triangles',len(mesh.loop_triangles),flush=True)
    layer=mesh.uv_layers.new(name='Barbs')
    layer.data.foreach_set('uv',[c for loop in mesh.loops for c in uv[loop.vertex_index]])
    attr=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    mesh.color_attributes.active_color=attr
    count=18
    dirs=[Vector((sqrt(t)*cos(i*2.4),sqrt(t)*sin(i*2.4),sqrt(1-t)))
          for i in range(count) for t in [(i+.5)/count]]
    bvh=BVHTree.FromPolygons([v.co for v in mesh.vertices],
                            [p.vertices[:] for p in mesh.loop_triangles],all_triangles=True)
    for v,base,out in zip(mesh.vertices,colors,attr.data):
        start=v.co+v.normal*.000048
        q=v.normal.to_track_quat('Z','Y')
        local=0.
        for ray in dirs:
            d=bvh.ray_cast(start,q@ray,.018)[3]
            if d is not None: local+=1.-d/.018
        out.color=(*tint(base,1.-.762*local/count),1.)
    mesh.materials.append(material)
    obj=bpy.data.objects.new(label,mesh)
    objects.objects.link(obj)
    print(label,'Y-up bounds',[(min(v[i]*s for v in obj.bound_box),max(v[i]*s for v in obj.bound_box))
                               for i,s in [(0,1),(2,1),(1,-1)]],flush=True)

for side in [1,-1]:
    rng=Random(481+side)
    verts,faces,colors,uv=[],[],[],[]
    shoulder()
    for quill in quills: feather(quill)
    for face in [1,-1]: coverts(face)
    edge_mantle()
    for face in [1,-1]: saddle(face)
    collar()
    bake('RoyalL' if side>0 else 'RoyalR')

glb=ROOT/'public/wings.glb'
bpy.ops.export_scene.gltf(filepath=str(glb),export_yup=True,export_vertex_color='ACTIVE',
                          export_texcoords=True,export_animations=False)
data=glb.read_bytes()
doc=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
assert {n['name'] for n in doc['nodes']}=={'RoyalL','RoyalR'}
for node in doc['nodes']:
    assert not set(node)&{'matrix','rotation','translation','scale'}
    prim=doc['meshes'][node['mesh']]['primitives']
    assert len(prim)==1 and {'POSITION','COLOR_0','NORMAL','TEXCOORD_0'}<=set(prim[0]['attributes'])
print('GLB bytes',len(data))
scene.world=bpy.data.worlds.new('Silver atmosphere')
scene.world.color=(.28,.31,.35)
scene.render.engine='CYCLES'
scene.cycles.samples=8
scene.render.resolution_x=1520
scene.render.resolution_y=900
scene.view_settings.view_transform='AgX'
def place(obj,xyz,aim,axis):
    obj.location=xyz
    obj.rotation_euler=(Vector(aim)-obj.location).to_track_quat('-Z',axis).to_euler()
    rig.objects.link(obj)
for name,xyz,axis in [('Dorsal',(0,.25,.74),'X'),('Ventral',(0,.28,-.74),'X')]:
    cam=bpy.data.objects.new(name,bpy.data.cameras.new(name))
    cam.data.type='ORTHO'
    cam.data.ortho_scale=.545
    cam.data.clip_start=.005
    cam.location=(-.035,.255,xyz[2])
    cam.rotation_euler=(0 if name=='Dorsal' else pi,0,-pi/2)
    rig.objects.link(cam)
scene.camera=bpy.data.objects['Dorsal']
for name,power,xyz,size,tone in [
    ('Strip',4.5,(-.43,.07,.54),.5,(1.,.82,.64)),
    ('Sky',3.8,(.38,.52,.63),.55,(.76,.87,1.)),
    ('Rim',6.,(.04,.57,-.57),.6,(1.,.81,.62))]:
    data=bpy.data.lights.new(name,'AREA')
    data.energy=power
    data.size=size
    data.color=tone
    place(bpy.data.objects.new(name,data),xyz,(0,.22,0),'Y')
for screen in bpy.data.screens:
    for a in screen.areas:
        if a.type=='VIEW_3D':
            view=a.spaces.active
            view.overlay.show_overlays=False
            view.shading.color_type='VERTEX'
            view.region_3d.view_location=(-.035,0,0)
            view.region_3d.view_distance=.81
            view.region_3d.view_rotation=Euler((.2,.05,-pi/2)).to_quaternion()
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/wings.blend'),compress=True)
