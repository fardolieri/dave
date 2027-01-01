"""The chosen rounds (take.py's) as src/core/gloamwalk.ts.
python -I bake.py <walk.json>:<name> <jog.json>:<name> <out.ts>
Where in a round the right foot is down and for how long is read off its height by eye: `touch` and `down` below."""
import json, sys
import numpy as np
B,S,W=24,9,17; ANK,BALL=.08,.12
def even(t):
    half=lambda x:np.roll(x,16,0); g=lambda k:np.array(t[k])
    return dict(hips=(g('hips')+half(g('hips'))*[-1,1,1,1,-1,-1])/2,chest=(g('chest')+half(g('chest'))*[1,-1,-1])/2,foot=(g('footR')+half(g('footL'))*[-1,1,1,1,-1])/2,arm=(g('armR')+half(g('armL')))/2)
def at(x,q,harm=None):
    """Any moment of a round, as a sum of waves."""
    F=np.fft.rfft(x,axis=0)/len(x); q=np.atleast_1d(q); o=np.tile(F[0].real,(len(q),1)) if x.ndim>1 else np.full(len(q),F[0].real)
    for h in range(1,(harm or 15)+1): w=np.exp(2j*np.pi*h*q); o=o+2*((w[:,None] if x.ndim>1 else w)*F[h]).real
    return o
def bake(t,touch,down):
    e=even(t); L=t['long']; f=e['foot']; q=touch+np.arange(B)/B
    body=np.hstack([at(e['hips'],q,5),at(e['chest'],q,5),at(e['arm'],q,5)])
    ahead=lambda q:-at(f[:,2],q)+L*np.asarray(q)
    # Where it stands while it stands flat, from where the body was as it came down.
    u=np.linspace(0,1,40)*down*.55+touch; flat=float(np.median(ahead(u)))-L*touch; beside=float(np.median(at(f[:,0],u)))
    st=at(f[:,3],touch+np.linspace(0,1,S)*down); g=np.linspace(0,1,W); sq=touch+down+g*(1-down); A=ahead(sq); ee=(A-A[0])/(A[-1]-A[0])
    x=at(f[:,0],sq); x=x-(x[0]+(x[-1]-x[0])*ee); y=at(f[:,1],sq); p=at(f[:,3],sq)
    return dict(speed=t['speed'],long=L,down=down,ahead=flat,beside=beside),body,st,np.stack([ee,x,y,p],1)
def rows(a,k=1000): return '['+', '.join('['+', '.join(str(int(round(v*k))) for v in r)+']' for r in a)+']'
def emit(name,doc,r):
    n,b,s,w=r; return f"""/** {doc} */
export const {name}: Take = {{
  speed: {n['speed']:.3f}, long: {n['long']:.3f}, down: {n['down']:.3f}, ahead: {n['ahead']:.3f}, beside: {n['beside']:.3f},
  body: {rows(b)},
  stands: {rows(s[:,None])},
  swings: {rows(w)},
}};
"""
w,c=(json.load(open(f))[n] for f,n in (a.rsplit(':',1) for a in sys.argv[1:3]))
J=bake(c,.085,.265); K=bake(w,0.,.54)
for n,r in (('jog',J),('walk',K)): print(n,{k:round(v,3) for k,v in r[0].items()},'stand',r[2].round(2),'\nswing',r[3].round(2).tolist())
open(sys.argv[3],'w').write("""// Two rounds of real steps, for core/gloamgait.ts: how somebody really walks, and how somebody really jogs. Made by
// scripts/gloam-lab/bake.py out of recordings, scaled to a wayfarer's legs, the left side made like the right. A sprint is
// the jog in longer and quicker steps.

/** One round of two steps, from the moment the right foot comes down. In millimetres and thousandths of a radian. */
export type Take = {
  /** How fast they went, in metres a second, and how long the round is, in metres. */
  speed: number; long: number;
  /** How much of the round a foot is down, how far ahead of the body it comes down, and how far beside its middle. */
  down: number; ahead: number; beside: number;
  /** At evenly parted moments: the hips' x, height, z, pitch, yaw and roll, the chest's pitch, yaw and roll, the right arm's swing, out, turn and bend. The left arm is half a round behind. */
  body: readonly (readonly number[])[];
  /** A foot's pitch while it is down. */
  stands: readonly (readonly number[])[];
  /** On its way: how much of the way is behind it, how far it goes round the other leg, how high its ankle is, and its pitch. */
  swings: readonly (readonly number[])[];
};
"""+emit('WALKS','Walk_Loop of the Universal Animation Library by Quaternius (CC0).',K)+emit('JOGS','Subject 9 of the Carnegie Mellon University Motion Capture Database, mocap.cs.cmu.edu, which was created with funding from NSF EIA-0196217.',J))
