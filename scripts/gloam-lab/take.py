"""One round of a walk out of a recording, as GLOAM's own pose over the round. Wants numpy.
python -I take.py <out.json> name=file[#clip] ...
.bvh: Carnegie Mellon's (cgspeed's conversion) or 100STYLE's, `#3.4` picks the rounds nearest to that speed; .glb: Quaternius, `#Walk_Loop`.
Our world: right x, up y, ahead -z. Angles as in gloamgait.ts: pitch over the x axis (ahead is negative), YXZ."""
import sys, json, struct, re, csv, os
import numpy as np
LEG = dict(high=.88, apart=.095, reach=.80, ankle=.08)
N = 32

def rx(a): c,s=np.cos(a),np.sin(a); o=np.ones_like(a); z=np.zeros_like(a); return np.stack([np.stack([o,z,z],-1),np.stack([z,c,-s],-1),np.stack([z,s,c],-1)],-2)
def ry(a): c,s=np.cos(a),np.sin(a); o=np.ones_like(a); z=np.zeros_like(a); return np.stack([np.stack([c,z,s],-1),np.stack([z,o,z],-1),np.stack([-s,z,c],-1)],-2)
def rz(a): c,s=np.cos(a),np.sin(a); o=np.ones_like(a); z=np.zeros_like(a); return np.stack([np.stack([c,-s,z],-1),np.stack([s,c,z],-1),np.stack([z,z,o],-1)],-2)
R = dict(X=rx, Y=ry, Z=rz)
unit = lambda v: v/np.linalg.norm(v,axis=-1,keepdims=True)
def yxz(m): return -np.arcsin(np.clip(m[...,1,2],-1,1)), np.arctan2(m[...,0,2],m[...,2,2]), np.arctan2(m[...,1,0],m[...,1,1])   # pitch, yaw, roll
def turned(p, a): return np.einsum('ij,...j->...i', ry(np.array(a)), p)

NAMES = 'hips neck head sR eR wR sL eL wL hR kR aR tR hL kL aL tL'.split()
BVH = dict(zip(NAMES, 'Hips Neck Head RightShoulder RightElbow RightWrist LeftShoulder LeftElbow LeftWrist RightHip RightKnee RightAnkle RightToe LeftHip LeftKnee LeftAnkle LeftToe'.split()))
UAL = dict(zip(NAMES, 'pelvis neck_01 Head upperarm_r lowerarm_r hand_r upperarm_l lowerarm_l hand_l thigh_r calf_r foot_r ball_r thigh_l calf_l foot_l ball_l'.split()))

CMU = dict(zip(NAMES, 'Hips Neck Head RightArm RightForeArm RightHand LeftArm LeftForeArm LeftHand RightUpLeg RightLeg RightFoot RightToeBase LeftUpLeg LeftLeg LeftFoot LeftToeBase'.split()))
RIG = dict(zip(NAMES, ['DEF-'+x for x in 'hips neck head upper_arm.R forearm.R hand.R upper_arm.L forearm.L hand.L thigh.R shin.R foot.R toe.R thigh.L shin.L foot.L toe.L'.split()]))

def bvh(path, cut=None):
    lines = open(path).read().split('\n'); joints=[]; stack=[]; i=0; end=False
    while not lines[i].startswith('MOTION'):
        w = lines[i].split()
        if w and w[0] in ('ROOT','JOINT'): joints.append(dict(name=w[1], up=stack[-1] if stack else -1, ch=[])); stack.append(len(joints)-1)
        elif w and w[0]=='End': end=True; stack.append(-9)
        elif w and w[0]=='OFFSET' and not (stack[-1]==-9): joints[stack[-1]]['off']=np.array(list(map(float,w[1:])))
        elif w and w[0]=='CHANNELS': joints[stack[-1]]['ch']=w[2:]
        elif w and w[0]=='}': stack.pop()
        i+=1
    dt=float(lines[i+2].split()[-1]); a,b = cut or (0,None)
    d=np.array([list(map(float,l.split())) for l in lines[i+3+a:(i+3+b if b else None)] if l.strip()])
    def pose(d):
        n=len(d); c=0; P=[];Q=[]
        for j in joints:
            off=np.tile(j['off'],(n,1)); m=np.tile(np.eye(3),(n,1,1))
            for ch in j['ch']:
                v=d[:,c]; c+=1
                if ch.endswith('position'): off[:,'XYZ'.index(ch[0])]=v
                else: m=m@R[ch[0]](np.radians(v))
            if j['up']<0: P.append(off); Q.append(m)
            else: P.append(P[j['up']]+np.einsum('nij,j->ni',Q[j['up']],j['off'])); Q.append(Q[j['up']]@m)
        return np.stack(P,1)/100,np.stack(Q,1)
    P,Q=pose(d); have=[j['name'] for j in joints]; cmu='RightUpLeg' in have
    P0,Q0=(P[:1],Q[:1]) if cmu else pose(np.zeros((1,d.shape[1])))   # (Carnegie Mellon's first frame is the pose with the arms out.)
    if cmu: P,Q=P[1:],Q[1:]
    ix=[have.index((CMU if cmu else BVH)[n]) for n in NAMES]
    return 1/dt, P[:,ix], Q[:,ix], P0[0,ix], Q0[0,ix]

def glb(path, clip, fps=60):
    b=open(path,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bin_=b[28+n:]
    def acc(k):
        a=j['accessors'][k]; v=j['bufferViews'][a['bufferView']]; c=dict(SCALAR=1,VEC3=3,VEC4=4,MAT4=16)[a['type']]
        assert a['componentType']==5126; return np.frombuffer(bin_,'<f4',a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(a['count'],c).astype(float)
    nodes=j['nodes']; up={c:i for i,x in enumerate(nodes) for c in x.get('children',[])}
    an=next(a for a in j['animations'] if a['name']==clip); long=max(j['accessors'][s['input']]['max'][0] for s in an['samplers'])
    T=np.arange(int(round(long*fps))+1)/fps; tr={}
    for ch in an['channels']:
        s=an['samplers'][ch['sampler']]; t=acc(s['input'])[:,0]; v=acc(s['output'])
        if s.get('interpolation')=='CUBICSPLINE': v=v.reshape(len(t),3,-1)[:,1]
        if ch['target']['path']=='rotation':
            for i in range(1,len(v)):
                if v[i]@v[i-1]<0: v[i]*=-1
        o=np.stack([np.interp(T,t,v[:,i]) for i in range(v.shape[1])],1)
        tr[(ch['target']['node'],ch['target']['path'])]=unit(o) if ch['target']['path']=='rotation' else o
    def mat(q): x,y,z,w=np.moveaxis(unit(q),-1,0); return np.stack([np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],-1),np.stack([2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],-1),np.stack([2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],-1)],-2)
    memo={}
    def world(i,still):
        if (i,still) in memo: return memo[i,still]
        x=nodes[i]; n=1 if still else len(T)
        g=lambda p,d: np.tile(np.array(x.get(p,d),float),(n,1)) if still or (i,p) not in tr else tr[i,p]
        p,q,s=g('translation',[0,0,0]),mat(g('rotation',[0,0,0,1])),g('scale',[1,1,1])
        if i in up: P,Q,S=world(up[i],still); p=P+np.einsum('nij,nj->ni',Q,S*p); q=Q@q; s=S*s
        memo[i,still]=(p,q,s); return memo[i,still]
    of=UAL if any(x.get('name')=='pelvis' for x in nodes) else RIG; ix=[next(i for i,x in enumerate(nodes) if x.get('name')==of[n]) for n in NAMES]
    W=[world(i,False) for i in ix]
    # The pose everything is measured from: the first of A_TPose, which stands straight.
    still=[world(i,True) for i in ix]
    return fps,np.stack([w[0] for w in W],1),np.stack([w[1] for w in W],1),np.stack([w[0][0] for w in still]),np.stack([w[1][0] for w in still])

I={n:i for i,n in enumerate(NAMES)}
def smooth(x,k):
    k=int(k)|1; w=np.hanning(k+2)[1:-1]; w/=w.sum(); p=np.pad(x,[(k//2,k//2)]+[(0,0)]*(x.ndim-1),mode='edge'); return np.apply_along_axis(lambda c:np.convolve(c,w,'valid'),0,p)

def rounds(fps,P,Q,P0,Q0,loop):
    """Everything turned so that they go along -z, over evenly parted moments of a round that begins when the right foot comes down."""
    # How the standing pose faces: from ankles to toes.
    f0=(P0[I['tR']]+P0[I['tL']]-P0[I['aR']]-P0[I['aL']]); face=np.arctan2(-f0[0],-f0[2]); P0=turned(P0,-face); R0=np.einsum('ij,njk->nik',ry(np.array(-face)),Q0)
    L=sum(np.linalg.norm(P0[I[a]]-P0[I[b]]) for a,b in (('hR','kR'),('kR','aR'))); scale=LEG['reach']/L
    def prep(P,Q,yaw): P=turned(P,-yaw); Q=np.einsum('ij,tnjk->tnik',ry(np.array(-yaw)),Q); return P,np.einsum('tnij,nkj->tnik',Q,R0)
    if loop:
        P,D=prep(P,Q,face); P=P[:-1]; D=D[:-1]; n=len(P)
        near=P[:,I['aR'],2]-P[:,I['hips'],2]; vs=[]
        # How fast the ground goes: as the ball of the foot does while it is as low as it gets.
        for f in 'RL':
            z=P[:,I['t'+f],2]; y=P[:,I['t'+f],1]; v=np.gradient(np.r_[z[-1],z,z[0]])[1:-1]*fps; low=(y<y.min()+.012)&(v>0); vs+=list(v[low])
        speed=float(np.percentile(vs,60))
        # Down: from the first moment the foot goes back with the ground.
        k=int(np.argmin(near)); return [(np.roll(P,-k,0),np.roll(D,-k,0),speed,n/fps)],scale,P0
    flat=smooth(P[:,I['hips']][:,[0,2]],fps*.7); vel=np.gradient(flat,axis=0)*fps; sp=np.linalg.norm(vel,axis=1); way=np.unwrap(np.arctan2(-vel[:,0],-vel[:,1])); bend=np.abs(np.gradient(way))*fps
    fore=np.einsum('ti,ti->t',P[:,I['aR']][:,[0,2]]-P[:,I['hips']][:,[0,2]],vel/np.maximum(sp,1e-6)[:,None])
    w=int(fps*.15); fore=smooth(fore,fps*.06); big=.5*np.percentile(fore,97); tops=[i for i in range(w,len(fore)-w) if fore[i]==fore[i-w:i+w+1].max() and fore[i]>big]
    out=[]
    for a,b in zip(tops,tops[1:]):
        if not .35<(b-a)/fps<1.6: continue
        if np.median(bend[a:b])>(.5 if fps<100 else .8): continue
        y=np.arctan2(*-(flat[b]-flat[a])); p,d=prep(P[a:b+1],Q[a:b+1],y); out.append((p,d,np.linalg.norm(flat[b]-flat[a])/(b-a)*fps,(b-a)/fps))
    return out,scale,P0

def frame(up,right):
    up=unit(up); right=unit(right-up*(up*right).sum(-1,keepdims=True)); return np.stack([right,up,np.cross(right,up)],-1)
def aims(m,d):
    # Which way a foot points is read off its axle, or it would turn round when the toes hang straight down.
    yaw=np.arctan2(-m[:,2,0],m[:,0,0]); return np.arctan2(d[:,1],-d[:,0]*np.sin(yaw)-d[:,2]*np.cos(yaw)),yaw
def table(P,D,speed,T,scale,P0):
    n=len(P); s=scale; at=lambda k:P[:,I[k]]
    mid=(at('hR')+at('hL'))/2; t=np.arange(n)/n if abs(P[0,0,2]-P[-1,0,2])<.2 else np.arange(n)/(n-1)
    # What they move by on the whole is taken out: the spot between the feet goes evenly.
    travel=(mid[-1]-mid[0]) if t[-1]==1 else np.zeros(3); travel=travel*[1,0,1]; base=(mid*[1,0,1])-travel*t[:,None]; base=base.mean(0)+travel*t[:,None]
    floor=min(at('aR')[:,1].min(),at('aL')[:,1].min()); ours=lambda v:(v-base)*s
    H=D[:,I['hips']]; out={}
    sole=lambda y:(y-floor)*s+LEG['ankle']
    c=ours(mid); hp,hy,hr=yxz(H)
    C0=frame((P0[I['neck']]-(P0[I['hR']]+P0[I['hL']])/2)[None],(P0[I['sR']]-P0[I['sL']])[None])[0]
    C=frame(at('neck')-mid,at('sR')-at('sL'))@C0.T; B=np.einsum('tji,tjk->tik',H,C); cp,cy,cr=yxz(B)
    out['hips']=np.stack([c[:,0],sole(mid[:,1]),c[:,2],hp,hy,hr],1); out['chest']=np.stack([cp,cy,cr],1)
    hp2,hy2,hr2=yxz(np.einsum('tji,tjk->tik',C,D[:,I['head']])); out['head']=np.stack([hp2,hy2,hr2],1)
    wide=abs(P0[I['hR'],0]-P0[I['hL'],0])/2*s
    for k,a in enumerate('RL'):
        side=-1 if k else 1; f=ours(at('a'+a)); m=D[:,I['a'+a]]; d=-m[:,:,2]
        out['foot'+a]=np.stack([f[:,0]+side*(LEG['apart']-wide),sole(at('a'+a)[:,1]),f[:,2],*aims(m,d)],1)
        u=np.einsum('tji,tj->ti',C,unit(at('e'+a)-at('s'+a))); g=np.einsum('tji,tj->ti',C,unit(at('w'+a)-at('e'+a)))
        outw=np.arcsin(np.clip(u[:,0]*side,-1,1)); sw=np.arctan2(-u[:,2],-u[:,1]); bend=np.arccos(np.clip((u*g).sum(1),-1,1))
        loc=np.einsum('tji,tj->ti',rx(sw)@rz(outw*side),g); tu=side*np.arctan2(-loc[:,0],-loc[:,2]); out['arm'+a]=np.stack([sw,outw,tu,bend],1)
    return out
def even(x,loop):
    n=len(x); X=np.r_[x,x[:1]] if loop else x; t=np.linspace(0,1,len(X)); q=np.arange(N)/N
    o=np.stack([np.interp(q,t,np.unwrap(X[:,i]) if i>2 or X.shape[1]<5 else X[:,i]) for i in range(X.shape[1])],1); e=np.stack([X[-1]-X[0]])*0 if loop else (X[-1]-X[0])[None]
    return o-e*(q[:,None]-.5)   # what does not close is spread over the round
def take(spec):
    path,_,clip=spec.partition('#'); loop=path.endswith('.glb')
    if loop: got=glb(path,clip)
    else:
        name=os.path.basename(path)[:-4]; st,kind=name.rsplit('_',1); cut=None
        if not st.isdigit():
         for r in csv.DictReader(open(os.path.join(os.path.dirname(path),'Frame_Cuts.csv'))):
            if r['STYLE_NAME']==st: cut=(int(r[kind+'_START']),int(r[kind+'_STOP']))
        got=bvh(path,cut)
    all_,scale,P0=rounds(*got,loop)
    if not all_: raise ValueError('no whole round in '+spec)
    if not loop and clip:   # the speed asked for, in their own metres a second scaled to us
        want=float(clip); all_=sorted(all_,key=lambda r:abs(r[2]*scale-want))[:max(6,len(all_)//5)]
    tabs=[table(p,d,v,T,scale,P0) for p,d,v,T in all_]
    mean={k:np.mean([even(t[k],loop) for t in tabs],0) for k in tabs[0]}; v=float(np.mean([a[2] for a in all_]))*scale; T=float(np.mean([a[3] for a in all_]))
    if not loop:
        # Left and right made alike: a round of one person's own small limp, over and over, reads as one.
        half=lambda x:np.roll(x,N//2,0); m=np.array([-1,1,1,1,-1,-1]); f=np.array([-1,1,1,1,-1]); c=np.array([1,-1,-1])
        mean=dict(hips=(mean['hips']+half(mean['hips'])*m)/2,chest=(mean['chest']+half(mean['chest'])*c)/2,head=(mean['head']+half(mean['head'])*c)/2,
            footR=(mean['footR']+half(mean['footL'])*f)/2,footL=(mean['footL']+half(mean['footR'])*f)/2,armR=(mean['armR']+half(mean['armL']))/2,armL=(mean['armL']+half(mean['armR']))/2)
    return dict(speed=v,long=v*T,secs=T,rounds=len(all_),scale=scale,speeds=[round(float(a[2]*scale),2) for a in all_][:60],**{k:np.round(x,4).tolist() for k,x in mean.items()})
if __name__=='__main__':
    res={}
    for a in sys.argv[2:]:
        k,_,spec=a.partition('='); 
        try: r=take(spec)
        except ValueError as e: print(k,e); continue
        res[k]=r
        H=np.array(r['hips']); kn=[]
        for s_,f in ((1,'footR'),(-1,'footL')):
            F=np.array(r[f]); d=np.hypot(np.hypot(F[:,0]-H[:,0]-s_*.095,F[:,1]-H[:,1]),F[:,2]-H[:,2]); kn.append(np.degrees(np.pi-np.arccos(np.clip((.42**2+.38**2-d**2)/(2*.42*.38),-1,1))))
        A=np.array(r['armR'])
        print(f"{k:14s} {r['speed']:.2f} m/s, stride {r['long']:.2f} m, {r['secs']:.2f} s, {r['rounds']} rounds, hips {H[:,1].min():.2f}-{H[:,1].max():.2f}, lean {np.degrees(H[:,3].mean()):.0f}+{np.degrees(np.array(r['chest'])[:,0].mean()):.0f}, knee at contact {kn[0][0]:.0f}, least {kn[0].min():.0f} most {kn[0].max():.0f}, arm {np.degrees(A[:,0].min()):.0f}..{np.degrees(A[:,0].max()):.0f} bend {np.degrees(A[:,3].min()):.0f}..{np.degrees(A[:,3].max()):.0f}")
    json.dump(res,open(sys.argv[1],'w'))
