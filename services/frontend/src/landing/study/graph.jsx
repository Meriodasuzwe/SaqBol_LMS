import { useState } from 'react';
import { RefreshCw } from 'lucide-react';

const nodes = {A:[53,175], B:[183,47], C:[197,280], D:[351,130], E:[409,295], F:[548,166]};
const edges = [
  ['AB',4,-14,-14], ['AC',2,-11,19], ['BC',5,-20,0],
  ['BD',3,10,-20], ['CD',2,14,17], ['CE',4,0,23],
  ['DE',6,20,-6], ['DF',3,6,-21], ['EF',3,15,16],
];
const paths = ['ACDF','ABDF','ACEF'];

export function Graph({route, label, mini = false}) {
  return <svg className={mini ? 'sl-mini-graph' : 'sl-map'} viewBox="0 0 610 356"
    role="img" aria-label={label}>
    {!mini && <g className="sl-pen" strokeWidth="3.5">
      <path d="M534 139V50q17-8 34 0t30-1v39q-12 9-30 1t-34 0" fill="#ffdb55"/>
      <path d="M555 47v38M578 53v38M534 69q17-8 34 0t30-1" strokeWidth="2"/>
      <path d="M535 51q9-5 20-3v19q-10-2-20 3zM555 67q12 3 23 5v19l-23-5zM578 53q11 2 19-3v19l-19 3z" fill="#161819" stroke="none"/>
      <path d="M28 114l-9-19M51 105l2-15M13 130L1 124"/>
    </g>}
    {edges.map(([id,weight,dx,dy]) => {
      const [x,y] = nodes[id[0]], [xx,yy] = nodes[id[1]];
      const position = route.indexOf(id);
      return <g key={id}>
        <line x1={x} y1={y} x2={xx} y2={yy} stroke="#202124" strokeWidth="3.6"/>
        {position >= 0 && <line key={route} className="sl-travel" x1={x} y1={y} x2={xx} y2={yy}
          pathLength={1} style={{animationDelay:position*.22+'s'}}/>}
        <text x={(x+xx)/2+dx} y={(y+yy)/2+dy+7} fontSize="24">{weight}</text>
      </g>;
    })}
    {Object.entries(nodes).map(([id,[x,y]]) => {
      const terminal = id==='A'||id==='F';
      const blue = route.includes(id) && !terminal;
      const r = terminal ? 39 : 34;
      return <g key={id} transform={'translate('+x+' '+y+')'}>
        <circle cy="5" r={r+1} fill="#14171a"/>
        <circle r={r} fill={terminal?'#ffdc53':blue?'#225bf5':'white'} stroke="#14171a" strokeWidth="3.5"/>
        <text y="10" fontSize="31" fill={blue?'white':'#14171a'}>{id}</text>
      </g>;
    })}
  </svg>;
}

export default function Routes({c}) {
  const [step,setStep] = useState(0);
  const route = paths[step];
  const weights = edges.filter(([edge]) => route.includes(edge)).map(([,n])=>n);
  return <figure className="sl-routes">
    <Graph route={route} label={c.graph}/>
    <figcaption>
      <output aria-live="polite" aria-label={c.path}>
        <span>{[...route].join(' → ')}</span>
        <span>{weights.join(' + ')} = <b>{weights.reduce((a,b)=>a+b,0)}</b></span>
      </output>
      <button aria-label={c.change} title={c.change} onClick={()=>setStep((step+1)%paths.length)}>
        <RefreshCw size={18} aria-hidden="true"/>
      </button>
    </figcaption>
  </figure>;
}
