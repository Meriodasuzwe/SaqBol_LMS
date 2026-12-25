import {useEffect, useState} from 'react';
import api from '../api';

export const activeParams = { params: {status: 'active'} };

export function useSection(path, options) {
  const [state, setState] = useState({});
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    setState({});
    api.get(path, options).then(({data}) => {
      if (live) setState({data});
    }).catch(() => {
      if (live) setState({error: true});
    });
    return () => { live = false; };
  }, [path, options, revision]);
  return {...state, retry: () => refresh(n => n + 1)};
}
