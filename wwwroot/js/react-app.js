// Prebuilt React Operations Hub (no build step required)
// Uses global React / ReactDOM from CDN scripts in the /app Razor page.
(function(){
  const { useState, useEffect } = React;

  async function api(url, { method='GET', body, token }={}) {
    const init = { method, headers: { 'Content-Type': 'application/json' } };
    if(body) init.body = JSON.stringify(body);
    if(token) init.headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, init);
    if(!res.ok) throw new Error(await res.text()||'Request failed');
    return res.json();
  }

  function useAuth(){
    const [user,setUser] = useState(()=> JSON.parse(localStorage.getItem('user')||'null'));
    const [token,setToken] = useState(()=> localStorage.getItem('jwt'));
    const login = (u,t)=>{ localStorage.setItem('user',JSON.stringify(u)); localStorage.setItem('jwt',t); setUser(u); setToken(t); };
    const logout = ()=>{ localStorage.removeItem('user'); localStorage.removeItem('jwt'); setUser(null); setToken(null); };
    return { user, token, login, logout };
  }

  function Login({ auth }){
    const [username,setUsername] = useState('');
    const [password,setPassword] = useState('');
    const [err,setErr]         = useState('');
    const submit = async e => {
      e.preventDefault(); setErr('');
      try {
        const d = await api('/api/auth/login',{ method:'POST', body:{ username, password }});
        auth.login(d.user, d.token); setUsername(''); setPassword('');
      } catch { setErr('Login failed'); }
    };
    if(auth.user) return React.createElement('div',{className:'alert alert-primary d-flex justify-content-between align-items-center'},
      React.createElement('div',null,['Signed in as ',React.createElement('strong',{key:'u'},auth.user.username),' ',
        React.createElement('span',{key:'r',className:'badge bg-light text-dark ms-2'},auth.user.role)]),
      React.createElement('button',{className:'btn btn-sm btn-outline-light',onClick:auth.logout},'Logout'));
    return React.createElement('form',{onSubmit:submit,className:'card p-3 shadow-sm mb-3'},
      React.createElement('h5',{className:'mb-2'},'Team Login'),
      React.createElement('div',{className:'row g-2'},
        React.createElement('div',{className:'col-md-4'},React.createElement('input',{className:'form-control',placeholder:'Username',value:username,onChange:e=>setUsername(e.target.value)})),
        React.createElement('div',{className:'col-md-4'},React.createElement('input',{className:'form-control',type:'password',placeholder:'Password',value:password,onChange:e=>setPassword(e.target.value)})),
        React.createElement('div',{className:'col-md-2 d-grid'},React.createElement('button',{className:'btn btn-primary',type:'submit'},'Login'))
      ),
      err && React.createElement('div',{className:'text-danger small mt-2'},err)
    );
  }

  function Locations({ auth, onOpen }){
    const [list,setList] = useState([]);
    const load = async ()=> { try { setList(await api('/api/locations')); } catch { setList([]); } };
    useEffect(()=>{ load(); },[]);
    const canAdd = auth.user?.role === 'Admin';
    const create = async ()=>{ const name = prompt('Location name?'); if(!name) return; await api('/api/locations',{method:'POST',body:{name,address:'TBD',latitude:0,longitude:0,organization:'Org'},token:auth.token}); load(); };
    return React.createElement('div',{className:'card p-3 shadow-sm mb-3'},
      React.createElement('div',{className:'d-flex justify-content-between mb-2'},
        React.createElement('h5',{className:'mb-0'},'Locations'),
        canAdd && React.createElement('button',{className:'btn btn-sm btn-success',onClick:create},'Add')
      ),
      React.createElement('div',{className:'table-responsive'},
        React.createElement('table',{className:'table table-sm table-hover'},
          React.createElement('thead',null,React.createElement('tr',null,[React.createElement('th',{key:1},'Name'),React.createElement('th',{key:2},'Org'),React.createElement('th',{key:3})])),
          React.createElement('tbody',null,
            list.map(l=> React.createElement('tr',{key:l.id},[
              React.createElement('td',{key:'n'},l.name),
              React.createElement('td',{key:'o'},l.organization),
              React.createElement('td',{key:'a',className:'text-end'},React.createElement('button',{className:'btn btn-outline-primary btn-sm',onClick:()=>onOpen(l.id)},'Open'))
            ])),
            !list.length && React.createElement('tr',null,React.createElement('td',{colSpan:3,className:'text-center text-muted'},'Loading…'))
          )
        )
      )
    );
  }

  function Location({ id, auth, onBack }){
    const [loc,setLoc] = useState(null);
    const load = async ()=>{ try { setLoc(await api(`/api/locations/${id}`)); } catch { setLoc(null); } };
    useEffect(()=>{ load(); },[id]);
    const manage = auth.user && (auth.user.role==='Admin' || auth.user.role==='Volunteer');
    const addItem = async ()=>{ const food = prompt('Food?'); if(!food) return; const qty = parseInt(prompt('Qty?')||'0',10); await api('/api/inventory',{method:'POST',body:{locationId:id,foodType:food,quantity:qty},token:auth.token}); load(); };
    if(!loc) return React.createElement('div',{className:'card p-3'},'Loading…');
    return React.createElement('div',{className:'card p-3'},
      React.createElement('div',{className:'d-flex justify-content-between mb-2'},[
        React.createElement('h5',{className:'mb-0',key:1},loc.name),
        React.createElement('button',{key:2,className:'btn btn-sm btn-outline-secondary',onClick:onBack},'Back')
      ]),
      manage && React.createElement('button',{className:'btn btn-sm btn-primary mb-2',onClick:addItem},'Add Item'),
      React.createElement('table',{className:'table table-sm'},
        React.createElement('thead',null,React.createElement('tr',null,[React.createElement('th',{key:1},'Food'),React.createElement('th',{key:2},'Qty')])),
        React.createElement('tbody',null,
          loc.inventory.map(it=> React.createElement('tr',{key:it.id},[
            React.createElement('td',{key:'f'},it.foodType),
            React.createElement('td',{key:'q'},it.quantity)
          ]))
        )
      )
    );
  }

  function App(){
    const auth = useAuth();
    const [openId,setOpenId] = useState(null);
    return React.createElement('div',{className:'container py-3'},[
      React.createElement(Login,{key:'login',auth}),
      openId ? React.createElement(Location,{key:'loc',id:openId,auth,onBack:()=>setOpenId(null)}) : React.createElement(Locations,{key:'list',auth,onOpen:setOpenId})
    ]);
  }

  const rootEl = document.getElementById('root');
  if(rootEl) ReactDOM.createRoot(rootEl).render(React.createElement(App));
})();