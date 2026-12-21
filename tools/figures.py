"""A Hole in the Sun | Blender 5.2, headless. Run with -b --factory-startup -P tools/figures.py.
The starling's outstretched wings share the shoulder origin. Main axis +X.
Units in metres for the observer and in wingspans for the birds.
"""
from pathlib import Path
import bpy, bmesh
from math import sin, cos, pi, tau, sqrt, tanh
from mathutils import Vector as V, Euler
from mathutils.bvhtree import BVHTree
from random import Random

root=Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
rng=Random(117)
models={}
def rgb(h):
    if not isinstance(h,str): return h
    a=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(t/12.92 if t<.04045 else ((t+.055)/1.055)**2.4 for t in a)
def tint(h,v): return tuple(x*v for x in rgb(h))
def lerp(a,b,t): return tuple(x+(y-x)*t for x,y in zip(a,b))
def reset():
    global vs,fs,colors
    vs=[]; fs=[]; colors=[]
def part(verts,faces,shade):
    offset=len(vs)
    vs.extend(V(p) for p in verts)
    fs.extend(tuple(i+offset for i in f) for f in faces)
    colors.extend(rgb(c) for c in (shade if type(shade)==list else [shade]*len(verts)))
def loft(n,rows,fn,shade):
    """Make a closed stack of cross-sections, sampled in circumferential order."""
    p=[]; f=[]; c=[]
    for j,row in enumerate(rows):
        for i in range(n):
            a=i*tau/n
            p.append(fn(row,a))
            c.append(shade(row,a) if callable(shade) else shade)
            if j>0:
                b=(j-1)*n+i; d=(j-1)*n+(i+1)%n
                f.append((b,d,d+n,b+n))
    f.extend((tuple(reversed(range(n))),tuple(range(len(p)-n,len(p)))))
    part(p,f,c)
def vertical(rows,h,n=16):
    loft(n,rows,lambda u,a:(u[0]+u[3]*cos(a),u[1]+u[4]*sin(a),u[2]),h)
def axial(rows,h,n=16):
    loft(n,rows,lambda u,a:(u[0],u[2]*cos(a),u[1]+u[3]*sin(a)),h)
def oval(p,r,h,n=10,m=6):
    if isinstance(r,(int,float)): r=(r,)*3
    vertical([(p[0],p[1],p[2]+r[2]*sin(a),r[0]*cos(a),r[1]*cos(a))
              for j in range(m+1) for a in [(j/m-.5)*3.02]],h,n)
def line(points,r,h,n=6):
    # Parallel transported section frame
    path=list(map(V,points)); rows=[]; normal=None
    for j,p in enumerate(path):
        axis=(path[min(j+1,len(path)-1)]-path[max(0,j-1)]).normalized()
        normal=axis.orthogonal().normalized() if normal is None else (normal-axis*normal.dot(axis)).normalized()
        rad=r[j] if type(r) in [tuple,list] else r
        rows.append((p,normal*rad,axis.cross(normal)*rad))
    loft(n,rows,lambda u,a:u[0]+u[1]*cos(a)+u[2]*sin(a),h)
def finish(name,ao,rough=.6,metal=.05):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vs,[],fs)
    assert not mesh.validate(verbose=True)
    bm=bmesh.new(); bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh); bm.free()
    for face in mesh.polygons: face.use_smooth=True
    mesh.update()
    mesh.calc_loop_triangles()
    tris=len(mesh.loop_triangles)
    print(name, len(vs),'verts',tris,'tris',flush=True)
    if name=='Flock': assert tris<=38
    if name=='Observer':
        # Positive influence is opt-in. The stockings and boots share the
        # observer mesh and overlap the hem vertically but remain rigid.
        wind=mesh.attributes.new(name='_COAT_WIND',type='FLOAT',domain='POINT')
        weights=[coat_wind.get(i,0.) for i in range(len(vs))]
        assert len(mesh.vertices)==len(weights) and any(weights)
        assert all(0.<=w<=1. for w in weights)
        assert all(not w for w in weights[:leg_end])
        wind.data.foreach_set('value',weights)
    # Bake short-range diffuse AO per part, so the opening of a wing never leaves
    # a stray shadow in the body. No stitches or calls to a renderer at runtime.
    layer=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    rays=20
    dirs=[V((sqrt(a)*cos(i*2.4),sqrt(a)*sin(i*2.4),sqrt(1-a))) for i in range(rays) for a in [(i+.5)/rays]]
    tree=BVHTree.FromPolygons(vs,fs)
    for v,c,out in zip(mesh.vertices,colors,layer.data):
        lum=1.
        if ao:
            p=v.co+v.normal*ao*.003
            q=v.normal.to_track_quat('Z','Y')
            for d in dirs:
                dist=tree.ray_cast(p,q@d,ao)[3]
                if dist is not None: lum-=.55/rays*(1-dist/ao)
        out.color=(*tint(c,lum),1.)
    mat=bpy.data.materials.new(name+' | Pigment + local occlusion')
    mat.use_nodes=True
    mat.use_backface_culling=(name!='Flock')
    bsdf=mat.node_tree.nodes.get('Principled BSDF')
    attr=mat.node_tree.nodes.new('ShaderNodeVertexColor')
    attr.layer_name='Pigment'; attr.location=(-370,220)
    mat.node_tree.links.new(attr.outputs[0],bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value=rough
    bsdf.inputs['Metallic'].default_value=metal
    mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj); models[name]=obj
    reset()

reset()
# The low-detail silhouette shares the shoulder and span of the feathered bird.
# Closed body, open tail and wings. Small cuts at the tips identify primaries.
part([(-.238,0,-.052),(-.006,-.047,-.006),(-.006,0,.048),(-.006,.047,-.006),
      (-.006,0,-.073),(.139,-.025,.016),(.139,0,.056),(.139,.025,.016),
      (.139,0,-.014),(.246,0,.026)],
     [(0,1+i,1+(i+1)%4) for i in range(4)]
     +[(1+i,1+(i+1)%4,5+(i+1)%4,5+i) for i in range(4)]
     +[(5+i,9,5+(i+1)%4) for i in range(4)],'171415')
part([(-.126,-.026,-.024),(-.313,-.073,-.051),(-.305,.073,-.051),(-.126,.026,-.024)],[(0,1,2,3)],'1C1717')
for s in [-1,1]:
    part([(x,s*y,z) for x,y,z in [(.061,.018,.002),(.104,.21,.021),(.078,.344,.012),(-.061,.5,-.011),
        (-.061,.447,-.009),(-.109,.474,-.011),(-.131,.361,.002),(-.099,.205,.003),(-.15,.008,-.022)]],
        [(0,1,7,8),(1,2,6,7),(2,3,4),(2,4,6),(4,5,6)],'201B18')
finish('Flock',0)
# Flight feathers are individual tapered, cupped lenses. Fan their axes and
# vary the shaft ridges instead of painting the feather boundaries on a card.
def feather(start,end,half,base,tip,bulge=0.,tilt=.0,thick=.0022,shaft=True):
    p=V(start); delta=V(end)-p
    lateral=V((-delta.y,delta.x,0)).normalized()
    up=V((0,0,1)); border=V(lateral)+up*tilt
    def track(t): return p+delta*t+up*(bulge*4*t*(1-t))
    def point(row,a):
        t,w=row
        return track(t)+border*(w*half*cos(a))+up*(w*(thick*sin(a)-half*.06*cos(a)**2))
    def color(row,a):
        t,w=row
        mix=max(0,(t-.23)/.77)**1.6
        return tint(lerp(rgb(base),rgb(tip),mix),(.54+.48*abs(sin(a)))*(.87 if sin(a)<0 else 1))
    loft(8,[(0,.16),(.23,.72),(.58,1.),(.8,.83),(.925,.52),(.984,.24),(1,.045)],point,color)
    if shaft:
        line([track(t)+up*(thick*w) for t,w in [(.38,.98),(.58,1.),(.8,.83),(.94,.47)]],
             [.00068,.00058,.00035,.0001],'74513A',4)
def wing(s):
    # Secondary remiges along the ulna. Outermost primaries sweep behind the wrist.
    ends=[(-.170,.064),(-.168,.091),(-.157,.119),(-.139,.146),(-.131,.177),(-.125,.205),(-.126,.233),(-.134,.264),(-.142,.294),
          (-.146,.327),(-.153,.36),(-.154,.394),(-.146,.429),(-.132,.456),(-.108,.484),(-.078,.5),(-.039,.492),(-.004,.47),(.031,.428),(.058,.395),(.068,.366)]
    for i,(x,y) in enumerate(ends):
        t=i/(len(ends)-1)
        a=.033+.32*t
        if i<9: a=.037+.19*t*1.9
        else: a=.193+(i-9)*.011
        q=.021*sin(a*9)
        endz=.009*sin(y*8)-.02*(y/.5)**3+.004*cos(i*.38)
        feather((.032+.04*sin(a*6.5),s*a,q-.008),(x,s*y,endz),
               .0235 if i<14 else .021,'231F23',rng.choice(['623E2C','674733','68432C','4F3529']),
               .007,-.16*s,.0029)
    rows=[(.013,-.032,-.001,.077,.021),(.062,-.024,.006,.092,.025),(.137,-.003,.014,.081,.021),(.217,.023,.021,.072,.018),(.28,.043,.016,.055,.013),(.33,.052,.006,.034,.008),(.38,.052,-.009,.014,.004),(.392,.052,-.013,.002,.001)]
    loft(14,rows,lambda u,a:(u[1]+u[3]*cos(a),s*u[0],u[2]+u[4]*sin(a)),
         lambda u,a:'253036' if sin(a)>.4 else '271F20')
    # Scallop the covert tiers over and under each wing.
    for upper in (-1,1):
        for j in range(2):
            count=14 if j==0 else 11
            for i in range(count):
                t=i/(count-1)
                y=.042+(.32 if j==0 else .29)*t
                x=.046+.04*sin(y*7)
                z=.021*sin(y*9)+(.009+.007*j)*upper*(1-.72*t)
                ex=-.112+.085*t+.046*j
                ey=y+.056*t**2-.007*j
                ez=.019*sin(y*9)-.009*t*t+upper*(.01+.008*j)*(1-.74*t)
                feather((x,s*y,z),(ex,s*ey,ez),.023,
                    '17191C' if not j else '20262A','433533' if j==0 else '414043',
                    upper*(.009+.002*j),-.12*s,.0035,False)
    # Taper the hinge inside the body. This keeps left/right wing geometry
    # separate even near the apex of a full stroke around the shoulder axis.
    span=.5/max(abs(v.y) for v in vs)
    for v in vs:
        v.y*=span
        limit=.315*abs(v.y)
        v.z=limit*tanh(v.z/limit)
    for degree in range(-72,73):
        a=degree*pi/180
        assert min(s*v.y*cos(a)-v.z*sin(a) for v in vs)>0
    finish('WingL' if s>0 else 'WingR',.016,.46,.13)
for s in [-1,1]: wing(s)
# Tapered horizontal section profile through belly, throat, forehead and lores.
profile=[(-.226,-.044,.014,.008),(-.181,-.036,.033,.019),(-.137,-.029,.048,.035),
    (-.082,-.022,.059,.048),(-.03,-.016,.065,.054),(.015,-.011,.063,.056),(.054,-.005,.051,.048),
    (.083,.005,.043,.040),(.107,.016,.041,.040),(.132,.023,.039,.036),(.149,.025,.033,.029),
    (.164,.025,.023,.018),(.174,.025,.011,.010)]
def plumage(u,a):
    if sin(a)<-.55: return '2C2322'
    if u[0]>.083: return '24222A'
    if u[0]>.025: return '263536'
    return '302C32' if sin(a)>.25 else '25232A'
axial(profile,plumage,28)
for i in range(10):
    t=i/9-.5
    feather((-.129,.041*t,-.024),(-.315+abs(t)*.033,.115*t,-.047-.006*abs(t)),.012,'282125','4C3324',-.002,.14,.002)
# Stipple the silky breast in warm cream and bronze, scaling markings toward the throat.
for i in range(230):
    j=rng.randrange(1,9); t=rng.random()
    x,z,w,h=lerp(profile[j],profile[j+1],t)
    a=rng.uniform(0,tau)
    if x>.075 and sin(a)>.09: continue
    n=V((0,cos(a),sin(a))); across=V((0,-sin(a),cos(a)))
    p=V((x,w*cos(a),z+h*sin(a)))+n*.0003
    along=V((1,(profile[j+1][2]-profile[j][2])*cos(a)/(profile[j+1][0]-profile[j][0]),(profile[j+1][1]-profile[j][1]+(profile[j+1][3]-profile[j][3])*sin(a))/(profile[j+1][0]-profile[j][0]))).normalized()
    k=rng.uniform(.6,1.25)
    part([p-along*.002*k-n*.0009,p+across*.0013*k-n*.0005,p+along*.009*k-n*.001,p-across*.0013*k-n*.0005,p+n*.00091],
         [(0,1,4),(1,2,4),(2,3,4),(3,0,4),(0,3,2,1)],
         [rng.choice(['BE9964','9E754C','806041']),'74543B','30282A','71503B','685344'])
# Fine beak split at commissure, nostrils, eye rims, black pupils, small catch lights.
axial([(.145,.024,.020,.012),(.165,.027,.014,.009),(.19,.027,.008,.006),(.22,.026,.004,.003),(.238,.024,.0005,.0004)],lambda u,a:'A37646' if sin(a)>.3 else '523B2A',10)
axial([(.149,.015,.017,.008),(.169,.016,.012,.005),(.209,.02,.005,.0025),(.236,.023,.0004,.0002)],'65462B',10)
for s in [-1,1]:
    oval((.179,.01*s,.03),(.006,.0014,.0017),'271817',8,4)
    for offset,r,h in [(0,.011,'3A3132'),(.002,.0098,'181519'),(.004,.0084,'805730'),(.006,.0069,'08080A')]:
        oval((.137,s*(.034+offset),.032), (r,r*.55,r),'%s'%h,16,8)
    oval((.14,.043*s,.035),.0017,'FFF1C8',8,5)
    # Folded legs, toe fans and claws tucked up to the body.
    line([(-.064,.026*s,-.052),(-.098,.031*s,-.069),(-.128,.029*s,-.071)],
          [.012,.006,.003],'563A2D')
    for j in range(3):
        line([(-.127,.029*s,-.071),(-.145,(.018+j*.011)*s,-.076+.004*j),(-.151,(.019+j*.012)*s,-.07+.004*j),(-.147,(.019+j*.012)*s,-.068+.004*j)],
             [.0027,.002,.0015,.00035],'5C4130',5)
finish('Bird',.018,.37,.16)
# The observer. The long hem trails to camera right in the sea breeze.
SCARLET='F31B15'; OXIDE='AC0D15'; POPPY='FF231A'; RED='D81211'
STOCKING='2D2022'; BOOTS='211D21'; SOLE='110F10'; HAIR='261918'; GOLD='D69337'
for s in [-1,1]:
    x=s*.079
    y=-s*.038
    vertical([(x,y,.048,.039,.042),(x,y,.14,.039,.047),(x,y,.208,.046,.054),
        (x,y,.319,.053,.058),(x,s*.017,.454,.053,.063),(x,s*.004,.525,.057,.067),
        (s*.074,-.022,.713,.063,.062),(s*.067,-.01,.918,.057,.042)],STOCKING)
    vertical([(x,y+.052,.0,.055,.119),(x,y+.052,.024,.057,.122),
              (x,y+.052,.034,.056,.121)],SOLE)
    vertical([(x,y+.052,.034,.055,.118),(x,y+.05,.069,.055,.116),
              (x,y+.029,.092,.053,.089),(x,y,.125,.048,.061),(x,y,.159,.049,.058),
              (x,y,.17,.052,.058),(x,y,.178,.05,.06),(x,y,.232,.054,.062)],BOOTS)
    vertical([(x,y,.228,.056,.064),(x,y,.243,.056,.064)],'352525')
    for j in range(4):
        z=.118+j*.025
        line([(x-.031,y+.047,z),(x,y+.062,z+.009),(x+.031,y+.047,z) ],.004,'524038')

leg_end=len(vs)
coat_wind={}
def bind_drape(start,profile,segments):
    # Assign the same weight to every vertex on one sewn section, including
    # the seam tube, even where the lower edge rises or falls in a fold.
    assert len(vs)==start+len(profile)*segments
    for j,(_,_,_,drape) in enumerate(profile):
        for i in range(segments):
            coat_wind[start+j*segments+i]=drape

def hem(u,a):
    h,w,d,drape=u
    wave=.6*cos(7*a+.3+drape)+.26*sin(13*a-drape)+.36*sin(5*a+.6)
    x=w*cos(a)
    y=d*sin(a)
    fold=.033*drape+.010
    return (x+.14*drape**2+.053*drape*cos(a)+cos(a)*wave*fold,
            y-.045*drape-.056*drape*max(0,cos(a))+sin(a)*wave*fold,
            h+drape**3*(.061*cos(3*a+.2)+.13*max(0.,cos(a))**2+.028*sin(6*a)))
def cloth(u,a):
    h,w,d,drape=u
    wave=.6*cos(7*a+.3+drape)+.26*sin(13*a-drape)+.36*sin(5*a+.6)
    return tint(POPPY if h>.482 else OXIDE,.80+.2*wave)
rows=[(.479,.356,.25,1),(.492,.356,.25,1),(.508,.352,.245,.982),(.586,.32,.229,.84),
      (.694,.278,.204,.66),(.827,.224,.169,.372),(.937,.185,.133,.156),(1.01,.165,.125,.061),
      (1.109,.127,.094,0),(1.187,.137,.105,0),(1.276,.157,.115,0),(1.342,.163,.118,0),
      (1.41,.197,.096,0),(1.449,.189,.082,0),(1.49,.108,.075,0)]
shell_start=len(vs)
loft(84,rows,hem,cloth)
bind_drape(shell_start,rows,84)
for a in [0,pi*.5,pi,pi*1.5]:
    seam=[]
    for u in rows[1:]:
        x,y,z=hem(u,a)
        seam.append((x+.002*cos(a),y+.002*sin(a),z))
    seam_start=len(vs)
    line(seam,.0034,OXIDE)
    bind_drape(seam_start,rows[1:],6)
for s in [-1,1]:
    # Articulated sleeves, cuff bands, leather gloves.
    x=s*.216
    vertical([(s*.233,.02,.887,.05,.06),(s*.229,.021,.93,.048,.058),(x,.009,1.015,.051,.057),
              (x,-.006,1.092,.055,.067),(x,-.003,1.116,.052,.062),(x,.008,1.14,.058,.07),
              (s*.197,.008,1.238,.061,.072),(s*.18,0,1.366,.066,.078),(s*.173,.003,1.41,.057,.071),
              (s*.171,0,1.444,.022,.035)],SCARLET)
    vertical([(s*.233,.02,.888,.052,.062),(s*.231,.02,.916,.052,.062)],OXIDE)
    oval((s*.233,.023,.867),(.036,.045,.065),'351F19')
    oval((s*.233,.047,.819),(.031,.034,.036),'311B1A')
    oval((s*.233,.089,.907),.0085,GOLD)
    for y,z in [(.094,1.181),(.102,1.261),(.103,1.342)]:
        oval((s*.056,y,z),.015,GOLD)
# Neck, high collar and short storm cape.
vertical([(0,0,1.45,.058,.059),(0,0,1.569,.053,.052)],'A76448')
vertical([(0,0,1.445,.099,.084),(0,0,1.47,.102,.088),(0,0,1.553,.105,.095)],OXIDE)
vertical([(0,0,1.39,.217,.137),(0,0,1.402,.215,.137),(0,0,1.479,.132,.105),
          (0,0,1.523,.116,.1)],SCARLET)
vertical([(0,0,1.089,.138,.108),(0,0,1.099,.138,.108),(0,0,1.137,.138,.106)],OXIDE,28)
for s in [-1,1]:
    oval((s*.028,-.108,1.112),(.048,.018,.027),RED)
for j in range(2):
    line([(0,-.112,1.121),(.051,-.137,1.047),(.068+j*.049,-.15,.97),(.147+j*.033,-.182,.934+j*.048)],.014,RED,8)
oval((0,.004,1.648),(.097,.093,.129),'C1805B',24,14)
oval((-.002,.093,1.633),(.016,.021,.024),'BE7954')
for s in [-1,1]:
    oval((s*.046,.085,1.652),(.012,.006,.005),'432523')
line([(-.022,.091,1.599),(0,.093,1.594),(.022,.091,1.599)],.0045,'7F3532')
# Wind-swept bob. The ends lift clear of the high collar.
hairrows=[(1.528,.103,.109),(1.552,.115,.116),(1.609,.119,.116),(1.667,.112,.113),
          (1.717,.1,.103),(1.753,.074,.081),(1.773,.048,.05),(1.78,.019,.02)]
def hair(u,a):
    h,w,d=u
    t=(1.78-h)/.252
    w+=.004*sin(17*a-.36*t)
    return (w*cos(a)+.05*t**3, -.01+d*sin(a)-.026*t**3,
            h+.16*max(0,sin(a))**4*t+.009*t*sin(5*a))
loft(48,hairrows,hair,lambda u,a:tint(HAIR,.84+.205*cos(19*a+.4*u[0])))
for i in range(32):
    a=rng.uniform(pi*.72,pi*2.21)
    strand=[V(hair(row,a-.05*(j/6)))+V((cos(a),sin(a),0))*.0016 for j,row in enumerate(hairrows[:7])]
    strand[0].x+=rng.uniform(0,.041)
    strand[0].z+=rng.uniform(-.036,.021)
    line(strand,[.001,.006,.005,.005,.004,.003,.001],rng.choice(['321D16','241614','39221A']),5)
finish('Observer',.084,.75,0.)

for name,obj in models.items():
    assert tuple(obj.location)==(0,0,0)
    assert tuple(obj.scale)==(1,1,1)
    print(name, 'bounds (Y up)',[(round(min(v[i]*s for v in obj.bound_box),5),
                                 round(max(v[i]*s for v in obj.bound_box),5)) for i,s in [(0,1),(2,1),(1,-1)]])
bpy.ops.export_scene.gltf(filepath=str(root/'public/figures.glb'),export_format='GLB',
    export_vertex_color='ACTIVE',export_yup=True,export_materials='EXPORT',export_attributes=True)
# Save the masters together at inspection scale, with the wings partially raised.
for key in ('Bird','WingL','WingR'):
    obj=models[key]; obj.location=(-.62,.1,.96); obj.scale=(2,2,2)
    obj.rotation_euler.x={'Bird':0.,'WingL':.76,'WingR':-.54}[key]
models['Observer'].location.x=.45
models['Flock'].location=(-.52,0,.39)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.shading.color_type='VERTEX'
            view.region_3d.view_location=(-.15,0,.94)
            view.region_3d.view_distance=3.3
            view.region_3d.view_rotation=Euler((1.57,0,.18)).to_quaternion()
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art/figures.blend'))
