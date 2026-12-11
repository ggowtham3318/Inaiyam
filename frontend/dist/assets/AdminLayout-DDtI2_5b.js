import{c as n,r as u,u as j,a as p,j as a,s,B as y,S as r,N as g,O as k,M as f,b as l}from"./index-TbCsbgFd.js";import{L as v,P as b}from"./ProfileAvatar-JeF5ascq.js";import{U as L}from"./users-Y-dstdFH.js";import"./supabase-B12s50R_.js";import"./user-round-C6GtrVYa.js";/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const N=n("ChartColumn",[["path",{d:"M3 3v16a2 2 0 0 0 2 2h16",key:"c24i48"}],["path",{d:"M18 17V9",key:"2bz60n"}],["path",{d:"M13 17V5",key:"1frdt8"}],["path",{d:"M8 17v-3",key:"17ska0"}]]);/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const M=n("LayoutDashboard",[["rect",{width:"7",height:"9",x:"3",y:"3",rx:"1",key:"10lvy0"}],["rect",{width:"7",height:"5",x:"14",y:"3",rx:"1",key:"16une8"}],["rect",{width:"7",height:"9",x:"14",y:"12",rx:"1",key:"1hutg5"}],["rect",{width:"7",height:"5",x:"3",y:"16",rx:"1",key:"ldoo1y"}]]);/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const C=n("MessageSquare",[["path",{d:"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",key:"1lielz"}]]);/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const A=n("UserRoundX",[["path",{d:"M2 21a8 8 0 0 1 11.873-7",key:"74fkxq"}],["circle",{cx:"10",cy:"8",r:"5",key:"o932ke"}],["path",{d:"m17 17 5 5",key:"p7ous7"}],["path",{d:"m22 17-5 5",key:"gqnmv0"}]]),w=[{to:"/admin",label:"Dashboard",icon:M},{to:"/admin/reports",label:"Reports",icon:N},{to:"/admin/users",label:"Users",icon:L},{to:"/admin/deletions",label:"Deletion requests",icon:A},{to:"/admin/messages",label:"Contact messages",icon:C}];function D(){const[d,t]=u.useState(!1),{signOut:c,user:e}=j(),m=p();async function h(){const{error:i}=await c();i||m("/")}return a.jsxs("div",{className:s.adminLayout,children:[a.jsxs("aside",{className:s.adminSidebar,children:[a.jsx(y,{}),a.jsxs("div",{className:s.adminIdentity,children:[a.jsx("span",{className:s.adminIdentityIcon,children:a.jsx(r,{size:16})}),a.jsxs("div",{children:[a.jsx("strong",{children:"Admin console"}),a.jsx("small",{children:"Staff workspace"})]})]}),a.jsx("p",{className:s.adminLabel,children:"Manage Inaiyam"}),a.jsx("nav",{"aria-label":"Admin navigation",children:w.map(({to:i,label:o,icon:x})=>a.jsxs(g,{to:i,end:i==="/admin","aria-label":o,children:[a.jsx(x,{size:17}),a.jsx("span",{className:s.adminNavText,children:o})]},i))}),a.jsxs("div",{className:s.adminAccount,children:[a.jsx("span",{children:e==null?void 0:e.email}),a.jsx("small",{children:"Administrator"})]}),a.jsxs("button",{className:s.logoutLink,"aria-label":"Log out",onClick:()=>t(!0),children:[a.jsx(v,{size:17}),a.jsx("span",{children:"Log out"})]})]}),a.jsxs("main",{className:s.adminMain,children:[a.jsxs("header",{className:s.adminTopbar,children:[a.jsxs("div",{children:[a.jsx("strong",{children:"Admin console"}),a.jsx("span",{children:" · Inaiyam Matrimony operations"})]}),a.jsxs("div",{className:s.adminTopbarActions,children:[a.jsxs("span",{className:s.badge,children:[a.jsx(r,{size:13})," Protected staff area"]}),a.jsx(b,{userId:e==null?void 0:e.id,label:"Administrator profile"})]})]}),a.jsx(k,{})]}),a.jsxs(f,{title:"Log out?",open:d,onClose:()=>t(!1),children:[a.jsx("p",{children:"Are you sure you want to log out of your profile?"}),a.jsxs("div",{style:{display:"flex",justifyContent:"flex-end",gap:12,marginTop:24},children:[a.jsx(l,{variant:"secondary",onClick:()=>t(!1),children:"Cancel"}),a.jsx(l,{onClick:()=>void h(),children:"Log out"})]})]})]})}export{D as AdminLayout};
