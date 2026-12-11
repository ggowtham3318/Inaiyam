import{c as p,r as c,f as u,j as r,s as f,g as y,h as d}from"./index-D0H_59NV.js";import{U as g}from"./user-round-oyHC1NS6.js";/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const j=p("LogOut",[["path",{d:"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",key:"1uf3rs"}],["polyline",{points:"16 17 21 12 16 7",key:"1gabdz"}],["line",{x1:"21",x2:"9",y1:"12",y2:"12",key:"1uyos4"}]]);function v({userId:e,label:o="Your profile"}){const[i,n]=c.useState(""),{data:a}=u({queryKey:["profile-avatar",e],enabled:!!e,staleTime:6e4,queryFn:async()=>{var s;const t=e?await y(e):null;return t?((s=(await d(t.id)).find(l=>l.preview))==null?void 0:s.preview)??"":""}});return r.jsx("span",{className:f.profileAvatar,role:"img","aria-label":o,title:o,children:a&&a!==i?r.jsx("img",{src:a,alt:"",decoding:"async",onError:()=>n(a)}):r.jsx(g,{size:17,"aria-hidden":"true"})})}export{j as L,v as P};
