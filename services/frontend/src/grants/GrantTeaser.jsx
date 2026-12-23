import {useEffect, useState} from 'react';
import {ArrowRight} from 'lucide-react';
import api from '../api';
import ProgramSearch from './ProgramSearch';

export default function GrantTeaser({site, c}) {
  const [programs,setPrograms] = useState([]);
  useEffect(()=>{
    if (site) return;
    const controller = new AbortController();
    api.get('analytics/grants/', {signal:controller.signal, inlineError:true})
      .then(({data})=>{if (!controller.signal.aborted)setPrograms(data.programs || [])})
      .catch(()=>{}); // The full page still offers a retry.
    return ()=>controller.abort();
  },[site]);
  return <section className="sl-grants sl-wrap">
    <div><h2>{c.teaser}</h2><p>{c.intro}</p></div>
    <div>
      {!!programs.length && <ProgramSearch programs={programs} c={c}
        choose={code=>window.location.assign('/grants?program='+encodeURIComponent(code))}/>}
      <a href={site+'/grants'}>{c.browse}<ArrowRight size={17}/></a>
    </div>
  </section>;
}
