"""A Hole in the Sun II — Sturnus vulgaris, flight study.
Run with Blender 5.2: blender -b --factory-startup -P tools/starling.py.
+X toward beak, origin at shoulder, one unit per wingspan. The paired
primary/secondary wings are supplied by the separate wing kit.
"""
from pathlib import Path
from random import Random
from math import sin, cos, sqrt, pi, exp, atan2, tau, radians
from functools import lru_cache
from bisect import bisect_right
from mathutils import Vector as V, Euler
from mathutils.bvhtree import BVHTree
import bpy
base=Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
rng=Random(229)
rnd=rng.uniform
def blend(a,b,t):
    return tuple(x+(y-x)*t for x,y in zip(a,b))
@lru_cache(None)
def lin(h):
    c=tuple(int(h[k:k+2],16)/255 for k in (0,2,4))
    return tuple(v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4 for v in c)
def rgb(h):
    return lin(h) if isinstance(h,str) else h
def tint(h,s):
    return tuple(v*s for v in rgb(h))
def clamp(x):
    return max(0.,min(1.,x))
def step(x):
    x=clamp(x); return x*x*(3-2*x)
def mix(h,t,u): return blend(rgb(h),rgb(t),clamp(u))
class Part:
    def __init__(self,name,radius,rough=.55,metal=.08,sheets=False):
        self.name='Star'+name
        self.v=[]; self.c=[]; self.f=[]; self.uv=[]
        self.radius=radius; self.rough=rough; self.metal=metal; self.sheets=sheets
        pieces.append(self)
    def vertex(self,p,c,u=.5,v=.5):
        self.v.append(V(p));self.c.append(rgb(c));self.uv.append((u,v))
    def grid(self,start,n,m,cyclic=True,flip=False,cap=True,close=False):
        for j in range(m if close else m-1):
            for i in range(n if cyclic else n-1):
                a=start+n*j; b=start+n*((j+1)%m)
                l=(i+1)%n
                q=(a+i,a+l,b+l,b+i)
                self.f.append(q[::-1] if flip else q)
        if cyclic and cap and not close:
            a=tuple(range(start,start+n)); b=tuple(range(start+(m-1)*n,start+m*n))
            self.f.extend((a if flip else a[::-1],b[::-1] if flip else b))
    def tube(self,path,radii,colors,n=8):
        start=len(self.v);pts=list(map(V,path)); tangent=None
        for j,p in enumerate(pts):
            axis=(pts[min(len(pts)-1,j+1)]-pts[max(0,j-1)]).normalized()
            tangent=axis.orthogonal().normalized() if tangent is None else (tangent-axis*axis.dot(tangent)).normalized()
            normal=axis.cross(tangent)
            r=radii[j] if isinstance(radii,list) else radii
            c=colors[j] if isinstance(colors,list) else colors
            for k in range(n):
                a=k*tau/n
                self.vertex(p+(tangent*cos(a)+normal*sin(a))*r,c,k/n,j/(len(pts)-1))
        self.grid(start,n,len(pts))
    def ellipsoid(self,center,u,v,w,c,n=12,m=8):
        z=len(self.v)
        for j in range(m+1):
            a=(j/m-.5)*3.10
            for i in range(n):
                t=i*tau/n
                self.vertex(V(center)+V(w)*sin(a)+(V(u)*cos(t)+V(v)*sin(t))*cos(a),c,i/n,j/m)
        self.grid(z,n,m+1,flip=V(u).cross(V(v)).dot(V(w))<0)
    def create(self,tree):
        mesh=bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.v,[],self.f)
        assert not mesh.validate(verbose=True)
        for p in mesh.polygons:p.use_smooth=True
        mesh.update(); mesh.calc_loop_triangles()
        print(self.name,len(self.v),'vertices,',len(mesh.loop_triangles),'triangles',flush=True)
        layer=mesh.uv_layers.new(name='Plume')
        for loop in mesh.loops: layer.data[loop.index].uv=self.uv[loop.vertex_index]
        layer=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
        for v,col,out in zip(mesh.vertices,self.c,layer.data):
            gain=1
            if self.radius:
                n=v.normal; q=n.to_track_quat('Z','Y'); p=v.co+n*.000021
                for ray in rays:
                    d=tree.ray_cast(p,q@ray,self.radius)[3]
                    if d is not None: gain-=.52*(1-d/self.radius)/len(rays)
            out.color=(*tint(col,gain),1)
        mat=bpy.data.materials.new(self.name+' | hand tinted AO')
        mat.use_nodes=True;mat.use_backface_culling=not self.sheets
        shader=mat.node_tree.nodes.get('Principled BSDF')
        ink=mat.node_tree.nodes.new('ShaderNodeVertexColor');ink.layer_name='Pigment'; ink.location=(-370,220)
        mat.node_tree.links.new(ink.outputs[0],shader.inputs['Base Color'])
        shader.inputs['Roughness'].default_value=self.rough
        shader.inputs['Metallic'].default_value=self.metal
        mesh.materials.append(mat)
        obj=bpy.data.objects.new(self.name,mesh)
        scene.collection.objects.link(obj)
        return len(mesh.loop_triangles)

pieces=[]
body=Part('Body',.004,.53,.13)
feathers=Part('Feathers',.0029,.43,.17,True)
bill=Part('Bill',.0026,.43,.06)
eye=Part('Eye',0,.14,.16)
catch=Part('Catch',0,.16,0)
lids=Part('Lids',.0019,.54,.1)
tail=Part('Tail',.006,.48,.08,True)
feet=Part('Feet',.005,.63,.01)
# Longitudinal stations in milliwingspans. Each row controls crown and keel
# independently. The neck narrows and the forward head section lifts off the keel.
stations=[
 (-221,-44,-47,4),(-203,-26,-54,22),(-168,-8,-60,35),(-139,9,-65,46),
 (-89,30,-72,56),(-36,42,-76,62),(-8,44.2,-73,62.9),(15,44,-65,60),
 (36,43.5,-53,55),(58,44,-39,49),(76,47,-27,44),(88,51,-20,42.6),
 (103,58,-14,42.8),(116,63,-11,42.6),(129,64,-8,41.1),(139,62,-4.5,37.7),
 (151,56,4,32),(161,47,10,24.5),(169,39,14,17.5),(175,33,17,10),(179,29,21,3)]
xs=[r[0] for r in stations]
@lru_cache(30000)
def profile(x):
    i=min(len(xs)-2,max(0,bisect_right(xs,x)-1));j=i+1
    t=clamp((x-xs[i])/(xs[j]-xs[i])); out=[]
    for k in (1,2,3):
        def slope(m):
            a=max(0,m-1); b=min(m+1,len(xs)-1)
            return (stations[b][k]-stations[a][k])/(xs[b]-xs[a])
        a=stations[i][k];b=stations[j][k]
        out.append(a+(b-a)*step(t)+(xs[j]-xs[i])*t*(1-t)*((1-t)*slope(i)-t*slope(j)))
    return out
def point(x,a,brow=True):
    top,low,r=profile(x)
    h=(top-low)*.5
    z=(top+low)*.5+sin(a)*h
    y=r*cos(a)
    if brow and x>102:
        # smooth inset under the orbital ring and raised brow
        rr=((x-134.6)/12)**2+((z-35)/11.2)**2
        y*=1-.081*exp(-rr)+.028*exp(-((z-46)/4.6)**2-((x-135)/12)**2)
    return V((x,y,z))*.001
def normal(x,a):
    dx=point(x+.12,a)-point(x-.12,a)
    da=point(x,a+.005)-point(x,a-.005)
    return da.cross(dx).normalized()
def plumage(x,a):
    belly=max(0,-sin(a))
    c=mix('252232','143636',step((x+44)/124))
    c=mix(c,'312339',step((x-49)/50))
    c=mix(c,'172D33',step((x-90)/47))
    return mix(c,'231F29',belly*step((63-x)/86)*.8)
n=64; m=107
for i in range(m):
    x=-221+400*i/(m-1)
    for j in range(n):
        a=tau*j/n
        body.vertex(point(x,a),tint(plumage(x,a),.52),j/n,i/(m-1))
body.grid(0,n,m)
# The contour coat is a staggered array of thin cambered vanes. Roots
# disappear into the skin, each crown rides over the previous row's rachis.
# Blade UVs always run edge-to-edge, base-to-tip.
layers=[]
x=-211.
while x<170:
    front=step((x-42)/59)
    interval=14.2-7.9*front
    top,low,r=profile(x)
    count=max(12,round(pi*(r+(top-low)*.5)/(6.65-3.48*front)))
    layers.append((x,count,interval,front))
    x+=interval
countVan=0
for row,(xt,count,delta,head) in enumerate(layers):
    for j in range(count):
        a=tau*(j+(.48 if row%2 else 0)+rnd(-.19,.19))/count
        xtip=xt+delta*rnd(-.25,.25)+2.5*sin(a*3+xt*.048)
        length=delta*rnd(2.26,3.04)
        root=min(174.,xtip+length)
        length=root-xtip
        if length<4: continue
        slip=rnd(-.047,.047)+.065*cos(a)*sin(.034*xtip+.2)+.036*cos(a)*head
        half=tau/count*rnd(.69,.90)
        # Keep the orbital patch and lore clear. Sweep the cheek coverts
        # under the eye and leave the eyelid ring unobstructed.
        if root>114:
            test=[point(root-length*t,a+slip*(t-.5)) for t in (.25,.63,1.)]
            if min(((p.x-.1347)/.0126)**2+((p.z-.035)/.0117)**2 for p in test)<1.0: continue
            if xtip>148 and abs(test[-1].z-.024)<.011: continue
        # Sparse pale buff tips, thickest on the lower breast and flank.
        buff=0
        if xtip<92 and rng.random()<(.20+.25*max(0,-sin(a)))*step((xtip+196)/66):
            buff=rnd(.31,.82)*(1-step((xtip-48)/64)*.6)
        shine=rnd(.67,1.27)
        pigment=mix(plumage(xtip,a),rng.choice(['413047','1C4643','23394A','2E2136']),rnd(.08,.47))
        peak=delta*.000154*rnd(.79,1.12)
        tipbend=rnd(-.00016,.00041)
        start=len(feathers.v)
        # Values are station, half-width, height. Notches and paired side
        # tips vary from feather to feather to break up regular highlights.
        vane=[(0,.31,-.5),(.32,.91,.23),(.56,1,.62),(.72,.88,.83),(.87,.55,.99),(.962,.22,1.06),(1,.018,1.09)]
        for t,w,h in vane:
            x=root-length*t
            angle=a+slip*(t-.5)+.012*sin(t*pi)
            N=normal(x,angle)
            for k in (-1.,-.41,0.,.41,1.):
                b=angle+half*w*k
                lift=peak*(h-(.28*abs(k)**1.77-.064*(1-abs(k)))*w)+tipbend*t**3
                p=point(x,b)+N*lift
                color=tint(pigment,shine*(.52+.61*t)*(.61+.39*(1-k*k)))
                stain=max(0,t-.778-.102*abs(k))/.222
                if buff: color=mix(color,'DEC293',buff*stain**1.62)
                feathers.vertex(p,color,.5+.5*k,t)
        feathers.grid(start,5,len(vane),False,True,False)
        # Pair the vane with thin separated barbs and occasional split tips.
        # Their bases are seated on the two outer quadrants of the rachis.
        for b in range(rng.choice([1,2,2,3])):
            k=rng.choice([-1.,1.])
            i=rng.choice([2,3,3,4])
            u=3 if k>0 else 1
            d=start+i*5+u
            p=feathers.v[d]; edge=feathers.v[d+5+int(k)]
            tip=feathers.v[d+10+int(k)]
            R=peak*.066
            N=normal(root-length*vane[i+1][0],a+slip*.13)
            startP=p-N*R*.36
            mid=p.lerp(edge,.81)+N*R*.69
            end=mid.lerp(tip,rnd(.43,1.18))+N*rnd(1.01,2.1)*R
            B=(mid-startP).normalized().cross(N)
            h0=len(feathers.v)
            for j0,(loc,r,lit) in enumerate([(startP,R*.7,.83),(mid,R*1.08,1.76),(end,R*.066,.77)]):
                for j1 in (-1,1):
                    col=mix(tint(pigment,lit),feathers.c[d+5],.31)
                    feathers.vertex(loc+B*(r*j1),col,.51+.32*k+.07*j1,vane[i+j0][0])
            feathers.grid(h0,2,3,False,False,False)
        countVan+=1
print('Body coverts',countVan,flush=True)
# Spherical cornea with a recessed radial iris, black limbal rim, pale inner
# reflection and two minute hard glints. The asymmetric eyelids follow it.
for side in [-1,1]:
    C=V((.1347,.0371*side,.0354))
    N=V((.295,side,.166)).normalized()
    U=V((1,0,0));U=(U-N*N.x).normalized();W=U.cross(N)*side
    def surround(a,r,h=0):
        return C+N*h+U*(r*cos(a))+W*(r*sin(a))
    n=72
    z=len(eye.v)
    rings=[(.00006,.00575,'050709'),(.0025,.00548,'08090D'),(.0047,.00483,'09090B'),
           (.0052,.00445,'110E0B'),(.00548,.00426,'714020'),(.00621,.00378,'A35A28'),
           (.00735,.00297,'673A21'),(.00805,.00220,'44281C'),(.0085,.00156,'1E1412'),
           (.00903,.00073,'0E0D10'),(.00942,-.00027,'141217'),(.0096,-.0018,'121016')]
    striae=[rnd(.55,1.6) for j in range(n)]
    for r,depth,col in rings:
        for j in range(n):
            a=j*tau/n
            g=striae[j]*(.93-.33*sin(a)) if .0053<r<.0081 else 1
            eye.vertex(surround(a,r,depth),tint(col,g),.5+.5*cos(a)*r/.0096,.5+.5*sin(a)*r/.0096)
    # +U cross W = -side*N, traverse around then outward.
    eye.grid(z,n,len(rings),flip=side<0,cap=False)
    eye.f.append(tuple(range(z,z+n))[::-side])
    # Upper and lower lids, satin inner bead and narrow warm waterline.
    z=len(lids.v)
    orbital=[(.00825,.00202,'1B1817'),(.00869,.00266,'352823'),(.00912,.00287,'825A42'),
             (.00955,.00255,'755039'),(.01012,.00198,'332323'),(.01091,.00157,'1C181C'),
             (.01196,.00126,'2A222A'),(.01302,.00071,'231F28'),(.0142,-.00161,'1E1F23'),
             (.0153,-.00412,'18191D')]
    for k,(r,d,c) in enumerate(orbital):
        for j in range(n):
            a=j*tau/n
            bulge=step((k-3)/4)
            axis=U*(r*cos(a)*(1+.18*bulge))+W*(r*sin(a)*(.956-.07*bulge))
            p=C+axis+N*(d+.00029*sin(a*3.0)+.00013*sin(a*22)*exp(-((k-2)/1.7)**2))
            lids.vertex(p,tint(c,(1-.29*sin(a))*rnd(.8,1.07)),j/n,k/9)
    lids.grid(z,n,len(orbital),flip=side<0,cap=False)
    # Inclined brow and slender contour filaments behind the eye.
    for j in range(21):
        a=.84+j*.228
        r=.01075+rnd(.0001,.0018)
        loc=surround(a,r,.00142)
        vec=-U*.006+W*(.0026*sin(a))
        lids.tube([loc-N*.00076,loc,loc+vec*.55+N*.00028,loc+vec-N*.0002],
                  [.00013,.00026,.000225,.000029],rng.choice(['24232A','32262B','243034']),4)
    # A short feathered lore and the nearly hair-like cheek below the eye.
    # Shape small overlapping vanes across the boundary of the eyelids.
    for j in range(180):
        x0=rnd(122.,167.)
        a=rnd(-.52,.82)
        if side<0:a=pi-a
        length=rnd(4.2,10.8)
        root=point(x0,a)
        if root.z<.0198 and x0>158: continue
        if x0-length<145 and abs(root.z-.035)<.0092: continue
        drift=rnd(-.034,.03)+.07*cos(a)*sin(a)
        width=rnd(.019,.039)
        h0=len(feathers.v)
        c=mix('151919',rng.choice(['26222B','272729','293438']),rnd(.16,.98))
        for v,r,d in [(0,.23,-.00049),(.39,1,.00033),(.74,.78,.00059),(1,.043,.00092)]:
            x=x0-length*v;theta=a+drift*v;f=normal(x,theta)
            for u in [-1.,0.,1.]:
                p=point(x,theta+width*u*r)+f*(d-.00016*abs(u)*r)
                feathers.vertex(p,tint(c,1.23-.4*abs(u)),.5+.5*u,v)
        feathers.grid(h0,3,4,False,True,False)
    # Fine radiating orbital coverts soften the transition from the dark
    # waterline to the iridescent cheek. Keep the cornea itself clear.
    for j in range(105):
        a=tau*(j+rnd(-.22,.22))/105
        lip=rnd(.0099,.0117)
        steer=-.16+.08*sin(a+1.3)
        width=rnd(.026,.057)
        radius=rnd(.0035,.0061)
        h0=len(feathers.v)
        pigment=mix('14151D','22252A',rng.random())
        for v,w,h in [(0,.53,.00116),(.26,1,.00224),(.61,.76,.00203),(1,.015,.00038)]:
            r=lip+radius*v
            for u in (-1,0,1):
                b=a+steer*v+w*width*u
                p=surround(b,r,h-.0002*abs(u)*w)
                feathers.vertex(p,tint(pigment,.87+.2*abs(u)),.5+u*.5,v)
        feathers.grid(h0,3,4,False,side<0,False)
    # Short swept plumes at the base of the beak on both the throat and
    # forecrown. Each small vane follows the changing curvature of the lore.
    for j in range(224):
        x0=rnd(158.2,175.)
        a=rnd(-1.39,1.54)
        if side<0:a=pi-a
        length=rnd(3.3,9.5)
        drift=rnd(-.049,.035)+.08*cos(a)*sin(a)
        width=rnd(.028,.057)
        h0=len(feathers.v)
        c=mix('10181A',rng.choice(['242029','252428','212E32']),rnd(.17,.82))
        for v,r,d in [(0,.17,-.00047),(.32,.89,.00028),(.69,.9,.00065),(1,.034,.00096)]:
            x=x0-length*v;theta=a+drift*v;f=normal(x,theta)
            for u in [-1.,0.,1.]:
                p=point(x,theta+width*u*r)+f*(d-.00013*abs(u)*r)
                feathers.vertex(p,tint(c,1.19-.4*abs(u)),.5+.5*u,v)
        feathers.grid(h0,3,4,False,True,False)
    for dx,dz,r,col in [(.00247,.00315,.00103,'FFF3CF'),(.00365,.0021,.00039,'FCDEAE'),(-.0039,-.0033,.00036,'938F91')]:
        p=C+N*(.00575-32*(dx*dx+dz*dz))+U*dx+W*dz
        catch.ellipsoid(p,U*r,W*(r*.88),N*(r*.49),col,12,6)
# Horn bill, upper plate, lower ramus, dark commissure and rounded nares.
# Each row is x, half-width, gape altitude, height, lower depth.
beak=[(143,18.2,18.1,5.4,4.7),(150,20.9,18.8,9.1,6.6),(158,20.2,19.5,14.2,7.8),
      (166,18.35,20.1,15.4,8.1),(174,14.9,20.7,14.6,7.4),(182,12.3,21.4,12.6,6.2),
      (196,9.2,22.1,9.8,5.1),(212,6.8,22.9,7.0,3.74),(226,4.46,23.4,4.7,2.55),
      (237,2.42,23.27,2.7,1.46),(244,1.05,22.9,1.32,.71),(246,.31,22.41,.62,.22)]
for side in [-1,0,1]:
    z=len(bill.v);n=28
    for i,(x,w,g,h,d) in enumerate(beak):
        m=step((x-146)/56)
        for j in range(n):
            a=tau*j/n; c=cos(a);s=sin(a)
            y=w*c
            if side:
                q=max(0,s)
                hh=h if side==1 else d
                gap=.41*(1-step((x-212)/34))+.07
                b=g+side*(gap+hh*q**(1.84 if side==1 else 1.2))
                if side<0:y*=.95
                if s<0: b+=side*.13*s
                col=mix('8F562B' if side>0 else '664634','F4B745' if side>0 else 'CE8732',m)
                col=mix(col,'FFDB76',q**3*.45)
                col=mix(col,'503322',.68*step((x-224)/24))
                if s<0: col='653C22'
            else:
                b=g+s*(.6*(1-step((x-212)/34))+.13)
                col='241716'; y*=.985
            bill.vertex((x*.001,y*.001,b*.001),col,j/n,i/(len(beak)-1))
    bill.grid(z,n,len(beak),flip=side==-1)
for side in [-1,1]:
    # One almond recess with a raised horn rim either side of the culmen.
    P=V((.177,side*.01127,.02647))
    T=V((.97,-side*.229,.023)).normalized()
    Q=V((.132,side*.854,.51));Q=(Q-T*T.dot(Q)).normalized()
    O=T.cross(Q)*side
    rings=[(.2,.00055,'1A1110'),(.62,.00074,'251A14'),(.76,.00111,'523019'),
           (.84,.00108,'C98739'),(1,.00036,'AC6828'),(1.31,-.00161,'875520')]
    z=len(bill.v);n=24
    for r,d,c in rings:
        for j in range(n):
            a=tau*j/n
            bill.vertex(P+T*(.0052*r*cos(a))+O*(.00124*r*sin(a))+Q*d,c)
    bill.grid(z,n,len(rings),flip=side<0,cap=False)
    bill.f.append(tuple(range(z,z+n))[::-side])
    bill.tube([(.150,.019*side,.018),(.158,.02045*side,.0194),(.166,.01839*side,.020),(.175,.0147*side,.0207)],
              [.00019,.00067,.0005,.0001],'523424')
# Rectrices. Thin cupped tail vanes in a shallow fan, lighter edges,
# transverse curve and a slight split in a few wind-worn tips.
fan_colors=[]
for index in range(12):
    q=(index-5.5)/5.5
    begin=V((-.145,.013*q,-.038-.002*q*q))
    end=V((-.309+.014*abs(q)**1.5+rnd(-.001,.001),.055*q,-.051-.009*q*q))
    delta=end-begin
    color=rng.choice(['241F27','21212B','29262C','231F26'])
    fan_colors.append(color)
    z=len(tail.v);n=9;m=24
    for i in range(m):
        t=i/(m-1);pivot=begin+delta*t
        pivot.z+=.0016*sin(t*pi)
        pivot.y-=.006*q*(1-step((t-.29)/.41))
        w=(.0095+.002*sin(t*pi))*(.28+.72*step(t/.22))*(1-.96*step((t-.898)/.102))
        for j in range(n):
            k=(j/(n-1)-.5)*2
            nick=.0011 if j in (0,n-1) and i in (13+index%4,18-index%3) else 0
            p=pivot+V((.0009*k*q,k*w-k*nick,-.00085*k*k-.0015*q*k+.00036*exp(-24*k*k)))
            c=mix(color,'896549',.32*(abs(k)**5+step((t-.924)/.076)))
            if j==4:c=mix(c,'584339',.37)
            # Keep the long shafts nearly straight under the shorter coverts.
            root=1-step((t-.27)/.31)
            c=mix(c,'202531',.66*root)
            tail.vertex(p,c,j/(n-1),t)
    tail.grid(z,n,m,False,False,False)
# Upper and lower tail coverts. Continue the mantle over the rounded
# pygostyle, splaying onto the bases of the rectrices. Use the tail mesh
# so the free ends follow the fan without a second draw call.
def tail_coverts():
    rng=Random(1229)
    for side in (1,-1):
        # Stagger the smaller feathers across the long shafts; tuck
        # outer tips closer to the flanks for a gently scalloped outline.
        for row,(end,span,count) in enumerate([(243,38,11),(230,35,10),(216,31,9),(203,28,8)]):
            for j in range(count):
                q=(2*j+1-count)/count
                ink=fan_colors[round((q+1)*5.5)]
                tip=-end+10*q*q+rng.uniform(-4,4)
                root=tip+51-5*q*q
                offset=len(tail.v)
                shade=rng.choice(['282739','222737','202D37','30253A','232633'])
                width=span/count*rng.uniform(1.34,1.64)
                glow=rng.uniform(.84,1.14)
                bend=rng.uniform(-1,1)
                for t,w in [(0,.19),(.23,.74),(.46,1),(.66,.98),(.82,.77),(.94,.40),(1,.025)]:
                    x=root+(tip-root)*t
                    fade=step((-x-202)/45)
                    shaft=q*span*(.52+.48*t)+bend*sin(pi*t)
                    for k in (-1,-.46,0,.46,1):
                        y=shaft+k*w*width
                        # Roll off the flanks into the fan. Each vane meets
                        # the rectrices at its own lateral position and depth.
                        crown,keel,r=profile(max(x,-217))
                        skin=(crown+keel)/2+side*(crown-keel)*.5*sqrt(max(0,1-(y/r)**2))
                        d=(-x-145)/164
                        lane=min(1.14,abs(y)/(13+42*d))
                        fan=-38-13*d+1.6*sin(pi*d)-(2+7*d)*lane**2
                        bridge=fan+side*(1.45+max(0,x+242)*(.27 if side==1 else .13)*(1-.55*lane**2))
                        z=bridge+side*max(0,side*(skin-bridge))*step((x+220)/19)
                        z+=side*(-3.6+step(t/.62)*4.55+row*.48-.74*k*k*w+.26*sin(pi*t))
                        color=tint(shade,glow*(.57+.66*t)*(.67+.33*(1-k*k)))
                        outer=mix(ink,'896549',.22*abs(k)**5)
                        if k==0:outer=mix(outer,'584339',.29)
                        color=mix(color,outer,fade)
                        u=k*(1-.44*fade)
                        v=t*(.96-.50*step((2.2-row)/2))
                        tail.vertex(V((x,y,z))*.001,color,(u+1)*.5,v)
                tail.grid(offset,5,7,False,side<0,False)
    # Lateral coverts sweep from the body onto the two outer rectrices.
    # Curl the vanes around the thin edge, with offset tips above and below.
    for flank in (-1,1):
        for row in range(3):
            for j in range(5):
                angle=(j-2)*.48+rng.uniform(-.09,.09)
                tip=-235+row*14+abs(j-2)*3+rng.uniform(-4,4)
                root=tip+54+rng.uniform(-3,3)
                offset=len(tail.v)
                shade=rng.choice(['282638','262636','1D3335','252F3C'])
                for t,width in [(0,.25),(.22,.74),(.45,1),(.65,.95),(.82,.78),(.94,.42),(1,.035)]:
                    x=root+(tip-root)*t
                    d=(-x-145)/164
                    crown,keel,r=profile(max(x,-217))
                    for k in (-1,-.5,0,.5,1):
                        a=angle+.38*k*width
                        # Start buried, then lift just past the contour plumage.
                        lift=step(t/.57)*4.6-2.5-.85*k*k*width
                        y=(r+lift)*cos(a)
                        z=(crown+keel)*.5+((crown-keel)*.5+lift)*sin(a)
                        wrap=step((-x-170)/33)
                        edge=13+42*d-6*(1-step((d-.29)/.41))+10
                        y+=wrap*(edge+lift-7*(1-cos(a))-5*step((t-.73)/.27)-y)
                        z+=wrap*(-38-13*d+1.6*sin(pi*d)-2-7*d+(3.6+row+lift-2.1*step((t-.75)/.25))*sin(a)-z)
                        color=mix(shade,'302938',step((-x-202)/32))
                        color=mix(color,'926E50',.12*abs(k)**5+.07*t**6)
                        tail.vertex(V((x,flank*y,z))*.001,color,(k+1)*.5,t*.88)
                tail.grid(offset,5,7,False,flank<0,False)
tail_coverts()
# Digitigrade legs are retracted against the body. A few residual scales
# can be seen just behind the belly and above the claw hooks.
for s in (-1,1):
    def toe(path,r,c,n=8):
        feet.tube([(x*.001,s*y*.001,h*.001) for x,y,h in path],
                  [a*.001 for a in r],c,n)
    toe([(-69,27,-49),(-89,29,-58),(-103,29,-65),(-112,30,-67),(-119,29,-67)],
        [11,8.4,5.3,4.6,4.0],['25212B','352633','493433','714E3C','653D2C'],12)
    toe([(-116,29,-67),(-121,29,-68),(-127,29,-68),(-134,29,-67)],
        [3.9,4.1,3.8,3.6],['86523B','8C5A3D','784632','A16A45'],12)
    for j in range(5):
        u=-118-2.91*j
        toe([(u,29,-67.2),(u-1.4,29,-67.5),(u-2.2,29,-67.2)],
            [3.9,4.2-.03*j,3.8],['975F40','845438','643D30'],9)
    for j in [-1,0,1]:
        bend=j*4.2
        tip=-154.8+4.2*abs(j)
        toe([(-132,29+j,-67),(-136,29+.7*bend,-67.7),(-139,29+bend,-68.4),
             (-144,29+1.28*bend,-69.2),(tip+3,29+1.42*bend,-68+j),(tip,29+1.6*bend,-66+j)],
            [2.1,2.27,1.86,1.9,1.44,1.39],['8E5237','AC7655','89533B','A17152','936044','71482F'])
        toe([(tip+.9,29+1.6*bend,-66.8+j),(tip-1,29+1.6*bend,-64.3+j),
             (tip-.6,29+1.67*bend,-62.5+j),(tip+2,29+1.7*bend,-61.2+j)],
            [1.52,1.13,.72,.1],['513729','352922','291D1A','48362D'])
    toe([(-124,29,-69),(-126,26,-71),(-128,24,-72),(-130,23,-70),(-131,22,-67)],
        [1.6,1.4,1.36,1.24,.31],['875034','805638','513221','37231A','271816'])
# Local ambient visibility of the entire resting body. The mobile wings
# are excluded from this static occlusion field.
verts=[]; faces=[]
for p in pieces:
    offset=len(verts);verts.extend(p.v)
    faces.extend(tuple(i+offset for i in face) for face in p.f)
tree=BVHTree.FromPolygons(verts,faces)
rays=[V((sqrt(q)*cos(2.4*i),sqrt(q)*sin(2.4*i),sqrt(1-q))) for i in range(16) for q in [(i+.5)/16]]
print('Total triangles',sum(p.create(tree) for p in pieces),flush=True)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.shading.color_type='VERTEX'; view.overlay.show_overlays=False
            view.region_3d.view_location=(-.025,0,0);view.region_3d.view_distance=.51
            view.region_3d.view_rotation=Euler((1.49,0,.14)).to_quaternion()
out=base/'public/starling.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_vertex_color='ACTIVE',
                          export_texcoords=True,export_yup=True,export_materials='EXPORT')
print('GLB',out.stat().st_size,'bytes')
bpy.ops.wm.save_as_mainfile(filepath=str(base/'art/starling.blend'))
