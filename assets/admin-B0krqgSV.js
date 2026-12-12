import{s as u}from"./supabase-CvfcJvS_.js";import{r as v}from"./guard-DJt8u0oL.js";import{R as p,a as l,P as b}from"./auth-C2d11UcG.js";const r=document.getElementById("member-list"),f=document.getElementById("admin-error"),g=document.getElementById("members-refresh");let a=null,L=null;function i(e){const s=document.createElement("div");return s.textContent=e,s.innerHTML}function _(e){f.textContent=e,f.classList.remove("hidden")}async function E(){r.innerHTML='<p class="admin-empty">加载中...</p>',f.classList.add("hidden");const{data:e,error:s}=await u.from("profiles").select("id, display_name, role, is_member, created_at").order("created_at",{ascending:!0});if(s){r.innerHTML=`<p class="admin-empty">成员列表加载失败：${i(s.message)}</p>`;return}if(!e||e.length===0){r.innerHTML='<p class="admin-empty">还没有成员。</p>';return}r.innerHTML="";for(const t of e){const o=t.id===L,m=l[a]??0,y=Object.keys(p).filter(n=>l[n]<=m&&n!=="guest").map(n=>`<option value="${n}" ${n===t.role?"selected":""}>${p[n]}</option>`).join(""),d=document.createElement("div");d.className="member-row",d.innerHTML=`
      <div class="member-info">
        <span class="member-name">${i(t.display_name||"未命名成员")}${o?"（我）":""}</span>
        <span class="member-meta">${i(t.id)}</span>
      </div>
      <div class="member-actions">
        <span class="member-state ${t.is_member?"":"off"}">${t.is_member?"成员":"已停用"}</span>
        <select class="role-select" data-id="${i(t.id)}" ${o||!t.is_member?"disabled":""}>
          ${y}
        </select>
      </div>
    `,r.appendChild(d)}r.querySelectorAll(".role-select").forEach(t=>{const o=t.value;t.addEventListener("change",async()=>{const m=t.value,{error:c}=await u.from("profiles").update({role:m}).eq("id",t.dataset.id);c?(_("角色修改失败："+c.message),t.value=o):await E()})})}async function $(){var s;const e=await v(b.MANAGE_MEMBERS);e&&(a=((s=e.profile)==null?void 0:s.role)||await w(e.session.user.id),L=e.session.user.id,document.getElementById("role-tag").textContent=p[a]||a,l[a]>=l[b.DANGER_ZONE]&&document.getElementById("danger-zone").classList.remove("hidden"),await E(),g.addEventListener("click",E))}async function w(e){const{data:s}=await u.from("profiles").select("role").eq("id",e).maybeSingle();return(s==null?void 0:s.role)||"user"}$();
