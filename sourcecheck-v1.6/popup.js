import { searchSources } from "./search.js";
import { formatCitation, toBibtex, toRis, normalizeDoi } from "./citations.js";
import { formatCitationSmart, formatCitationPresentation, hasCslRuntime } from "./citation-engine.js";
import {
  authorDisplayName, workFingerprint, mergeReferences, parseBibTeX, parseRIS,
  exportBibTeXLibrary, exportRISLibrary, exportLibraryJSON, exportLibraryCSV, normalizeTags
} from "./reference-library.js";
import { assessMetadata, compareCrossrefMetadata, citationQaSummary } from "./research-quality.js";

const $ = id => document.getElementById(id);
const claim = $("claim"), resultsNode = $("results"), statusNode = $("status"), savedNode = $("savedResults");
const evidenceNode = $("evidenceList"), evidenceDialog = $("evidenceDialog"), evidenceForm = $("evidenceForm");
let currentItems = [];
const STORE_SAVED = "sourcecheckSaved";
const STORE_PROJECTS = "sourcecheckProjects";
const STORE_EVIDENCE = "sourcecheckEvidence";
const STORE_PRESETS = "sourcecheckSearchPresets";
const DEFAULT_LIBRARY_COLUMNS = ["title", "authors", "year", "venue", "doi", "project"];

function esc(v){return String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;")}
function uid(prefix="sc"){try{return `${prefix}-${crypto.randomUUID()}`}catch{return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2,9)}`}}
function doiUrl(doi){const normalized=normalizeDoi(doi);return normalized?`https://doi.org/${normalized.split("/").map(encodeURIComponent).join("/")}`:""}
function safeHttpUrl(value){try{const url=new URL(String(value||""));return ["http:","https:"].includes(url.protocol)?url.href:""}catch{return ""}}
function sameWork(a,b){return workFingerprint(a)===workFingerprint(b)}
function authorText(w){const a=Array.isArray(w.authors)?w.authors.map(authorDisplayName):(w.authorships||[]).map(x=>x.author?.display_name||x.raw_author_name||"");const names=a.filter(Boolean);return names.length>3?`${names.slice(0,3).join(", ")} et al.`:names.join(", ")}
async function storage(){return await chrome.storage.local.get([STORE_SAVED,STORE_PROJECTS,STORE_EVIDENCE,"sourcecheckSettings"])}
async function getSaved(){return (await chrome.storage.local.get(STORE_SAVED))[STORE_SAVED]||[]}
async function getProjects(){return (await chrome.storage.local.get(STORE_PROJECTS))[STORE_PROJECTS]||[]}
async function getEvidence(){return (await chrome.storage.local.get(STORE_EVIDENCE))[STORE_EVIDENCE]||[]}
async function isSaved(item){return (await getSaved()).some(x=>sameWork(x,item))}
function normalizedForCitation(item){return {...item,authors:item.authors||undefined}}
async function getSettings(){return (await chrome.storage.local.get("sourcecheckSettings")).sourcecheckSettings||{}}
async function getPresets(){return (await chrome.storage.local.get(STORE_PRESETS))[STORE_PRESETS]||[]}
function appliedTheme(theme="light"){
  const chosen=theme==="system"?(globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches?"dark":"light"):theme;
  document.documentElement.dataset.theme=chosen;
  const button=$("toggleTheme");if(button){button.innerHTML=chosen==="dark"?'<span aria-hidden="true">☀</span>':'<span aria-hidden="true">☾</span>';button.title=chosen==="dark"?"Switch to light theme":"Switch to dark theme";button.setAttribute("aria-label",button.title)}
}
async function publishPreferences(settings){
  if(!settings?.syncPreferences||!chrome.storage?.sync)return;
  try{
    const presets=(await getPresets()).slice(0,10).map(p=>({id:p.id,name:String(p.name||"").slice(0,60),query:String(p.query||"").slice(0,240),options:p.options||{},updatedAt:p.updatedAt||0}));
    const fields=["style","rows","sort","fromYear","oaOnly","articlesOnly","theme","libraryView","libraryColumns"];
    const prefs=Object.fromEntries(fields.filter(k=>settings[k]!==undefined).map(k=>[k,settings[k]]));
    await chrome.storage.sync.set({sourcecheckSyncedPreferences:{settings:prefs,presets,updatedAt:settings.updatedAt||Date.now()}});
  }catch(error){console.warn("SourceCheck preference sync unavailable",error)}
}
async function persistSettings(patch){
  const old=await getSettings();const merged={...old,...patch,updatedAt:Date.now()};
  await chrome.storage.local.set({sourcecheckSettings:merged});await publishPreferences(merged);return merged;
}
async function loadSyncedPreferences(settings){
  if(!settings.syncPreferences||!chrome.storage?.sync)return settings;
  try{
    const {sourcecheckSyncedPreferences:remote}=await chrome.storage.sync.get("sourcecheckSyncedPreferences");
    if(!remote)return settings;
    if(Number(remote.updatedAt||0)>Number(settings.updatedAt||0)){
      const merged={...settings,...(remote.settings||{}),syncPreferences:true,updatedAt:remote.updatedAt};
      await chrome.storage.local.set({sourcecheckSettings:merged});
      if(Array.isArray(remote.presets))await chrome.storage.local.set({[STORE_PRESETS]:remote.presets.slice(0,10)});
      return merged;
    }
    await publishPreferences(settings);return settings;
  }catch(error){console.warn("Could not load synced SourceCheck preferences",error);return settings}
}
function activeLibraryColumns(settings){return Array.isArray(settings.libraryColumns)&&settings.libraryColumns.length?settings.libraryColumns:DEFAULT_LIBRARY_COLUMNS}
function metadataAuditMarkup(item){
  const audit=assessMetadata(item);const providerUrl=safeHttpUrl(item.providerUrl);const checked=audit.checkedAt?new Date(audit.checkedAt).toLocaleString():"No retrieval timestamp recorded";
  const scoreClass=audit.level==="strong"?"":audit.level;
  const missing=audit.missing.length?`<p><b>Missing or incomplete:</b> ${esc(audit.missing.join(", "))}.</p>`:`<p>Core bibliographic fields are present. Check the underlying publisher record before submission.</p>`;
  const retraction=item.is_retracted?`<p class="audit-warning"><b>Retraction signal:</b> ${esc(item.provider||"Metadata provider")} flags this record. Verify with the publisher and Crossref updates before citing.</p>`:`<p><b>Retraction signal:</b> No retraction flag was returned by ${esc(item.provider||"the metadata source")}. This is not a guarantee that the work has never been retracted.</p>`;
  return `<details class="source-audit"><summary>Source reliability & citation QA <span class="audit-score ${scoreClass}">${audit.score}/${audit.total} fields</span></summary><div class="audit-body"><p><b>Metadata provider:</b> ${esc(audit.provider)} · <b>Retrieved:</b> ${esc(checked)}</p>${missing}${retraction}<p><b>CSL formatting:</b> ${hasCslRuntime()?"Processor is available; verify the style output against your institution's guide.":"Fallback formatter active; do not treat the output as standards-verified CSL."}</p><div class="audit-actions">${providerUrl?`<a href="${esc(providerUrl)}" target="_blank" rel="noopener noreferrer">Open provider record</a>`:""}${normalizeDoi(item.doi||item.DOI)?'<button type="button" data-act="verify-crossref">Verify DOI via Crossref</button>':""}</div><div class="verification-result" aria-live="polite"></div></div></details>`;
}
async function verifyCrossrefMetadata(item, container){
  const result=container.querySelector(".verification-result");if(!result)return;
  const doi=normalizeDoi(item.doi||item.DOI);if(!doi){result.className="verification-result review";result.textContent="This source has no DOI to verify.";return}
  result.className="verification-result";result.textContent="Checking DOI, title, and year against Crossref…";
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),8000);
  try{
    const response=await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`,{headers:{Accept:"application/json"},signal:controller.signal});
    if(!response.ok)throw new Error(`Crossref returned HTTP ${response.status}.`);
    const json=await response.json();const metadata=json.message;if(!metadata?.DOI)throw new Error("Crossref did not return a matching DOI record.");
    const comparison=compareCrossrefMetadata(item,metadata);const link=`https://search.crossref.org/works/${encodeURIComponent(doi)}`;
    result.className=`verification-result ${comparison.matches?"verified":"review"}`;
    result.innerHTML=`<b>${comparison.matches?"Crossref metadata appears consistent":"Review metadata differences"}</b><br>${comparison.doiMatches?"DOI matches":"DOI mismatch"}; ${comparison.titleExact?"title matches exactly":comparison.titleOverlap>=.8?"title is very similar":"title differs"}; ${comparison.yearMatches?"year is consistent":"year differs"}. ${comparison.issues.length?`<br>${esc(comparison.issues.join("; "))}.`:""} <a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open Crossref record</a><br><small>Checked ${esc(new Date().toLocaleString())}. This is a metadata comparison, not a peer-review or validity verdict.</small>`;
  }catch(error){result.className="verification-result error";result.textContent=`Could not verify with Crossref: ${error.name==="AbortError"?"request timed out":error.message}`}
  finally{clearTimeout(timeout)}
}

async function copy(text,btn){
  try{await navigator.clipboard.writeText(String(text))}
  catch(primaryError){let field;try{field=document.createElement("textarea");field.value=String(text);field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();if(!document.execCommand("copy"))throw primaryError}
  catch(error){statusNode.textContent="Could not copy to clipboard. Check browser clipboard permissions and try again.";return}
  finally{field?.remove()}}
  if(btn){const old=btn.textContent;btn.textContent="Copied";setTimeout(()=>{if(btn.isConnected)btn.textContent=old},900)}
}
function download(name,type,content){const a=document.createElement("a");const objectUrl=URL.createObjectURL(new Blob([content],{type}));a.href=objectUrl;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000)}

async function saveToggle(item,btn){
  let saved=await getSaved();const idx=saved.findIndex(x=>sameWork(x,item));
  if(idx>=0){saved.splice(idx,1);btn.textContent="Save";btn.classList.remove("saved")}
  else{saved.unshift({...item,savedAt:Date.now(),tags:item.tags||[],note:item.note||"",projectId:item.projectId||""});btn.textContent="Saved";btn.classList.add("saved")}
  await chrome.storage.local.set({[STORE_SAVED]:saved});await refreshSavedCount();
  if(document.querySelector('[data-tab="libraryPanel"]').classList.contains("active"))await renderSaved();
}

async function projectOptions(selected="", includeAll=false){
  const projects=await getProjects();
  return `${includeAll?'<option value="">All sources</option>':''}${projects.map(p=>`<option value="${esc(p.id)}" ${p.id===selected?"selected":""}>${esc(p.name)}</option>`).join("")}`;
}

async function card(item,index,mode="search"){
  const style=$("style")?.value||"apa";const citationPresentation=await formatCitationPresentation(normalizedForCitation(item),style);const citation=citationPresentation.text;const durl=doiUrl(item.doi);const oa=safeHttpUrl(item.open_access?.oa_url);const recordUrl=safeHttpUrl(item.url);const saved=await isSaved(item);const abstract=String(item.abstract||"").trim();const projects=mode==="saved"?await getProjects():[];const projectName=projects.find(p=>p.id===item.projectId)?.name||"No project";
  const organizer=mode==="saved"?`<details class="library-organize"><summary>Organize source · ${esc(projectName)}</summary>
    <form data-act="organize" data-index="${index}">
      <div class="org-grid">
        <label>Project folder<select data-field="project">${await projectOptions(item.projectId||"")}</select></label>
        <label>Tags<input data-field="tags" value="${esc((item.tags||[]).join(", "))}" placeholder="climate, methods" /></label>
        <label class="wide">Personal notes<textarea data-field="note" rows="3" placeholder="Why this source matters, key limitations…">${esc(item.note||"")}</textarea></label>
      </div><div class="org-actions"><button class="secondary" type="submit">Save organization</button></div>
    </form></details>`:"";
  const itemTags=(item.tags||[]).length||projectName!=="No project"?`<div class="tag-line">${(item.tags||[]).map(t=>`<span class="tag">${esc(t)}</span>`).join("")}${projectName!=="No project"?`<span class="tag project-tag">${esc(projectName)}</span>`:""}</div>`:"";
  return `<article class="result ${item.is_retracted?"retracted":""}" data-index="${index}">
    <h3>${esc(item.title||item.display_name||"Untitled source")}</h3>
    <div class="meta">${esc(authorText(item)||"Unknown author")}${item.year||item.publication_year?` · ${esc(item.year||item.publication_year)}`:""}${item.venue?` · ${esc(item.venue)}`:""}</div>
    ${mode==="saved"?itemTags:""}
    <div class="signals"><span class="pill">${Number(item.cited_by_count||0).toLocaleString()} citations</span>${item.open_access?.is_oa?`<span class="pill oa">Open access</span>`:""}${item.type?`<span class="pill">${esc(String(item.type).replaceAll("-"," "))}</span>`:""}${item.is_retracted?`<span class="pill bad">Retracted</span>`:""}${item.imported?`<span class="pill">Imported</span>`:""}</div>
    ${item.is_retracted?`<div class="warning">⚠ This work is flagged as retracted. Verify the warning with the publisher or a trusted retraction database.</div>`:""}
    ${abstract?`<details class="abstract"><summary>Abstract preview</summary><p>${esc(abstract)}</p></details>`:""}
    ${mode==="saved"&&item.note?`<div class="evidence-notes">${esc(item.note)}</div>`:""}
    <div class="citation">${citationPresentation.html}</div>
    ${metadataAuditMarkup(item)}
    <div class="result-actions"><button data-act="citation">Copy ${style.toUpperCase()}</button><button data-act="bibtex">BibTeX</button><button data-act="ris">RIS</button>
      <button data-act="save" class="savebtn ${saved?"saved":""}">${saved?"Saved":"Save"}</button><button data-act="evidence">Record evidence</button>
      ${durl?`<a href="${esc(durl)}" target="_blank" rel="noopener noreferrer">DOI</a>`:""}${oa?`<a href="${esc(oa)}" target="_blank" rel="noopener noreferrer">Free full text</a>`:""}${recordUrl?`<a href="${esc(recordUrl)}" target="_blank" rel="noopener noreferrer">Record</a>`:""}
    </div>${organizer}
  </article>`;
}

async function wireCards(container,items,mode="search"){
  for(const node of container.querySelectorAll(".result")){
    const item=items[Number(node.dataset.index)];
    node.querySelector('[data-act="verify-crossref"]')?.addEventListener("click",()=>verifyCrossrefMetadata(item,node));
    node.querySelector('[data-act="citation"]')?.addEventListener("click",async e=>copy(await formatCitationSmart(normalizedForCitation(item),$("style")?.value||"apa"),e.currentTarget));
    node.querySelector('[data-act="bibtex"]')?.addEventListener("click",e=>copy(toBibtex(normalizedForCitation(item)),e.currentTarget));
    node.querySelector('[data-act="ris"]')?.addEventListener("click",e=>copy(toRis(normalizedForCitation(item)),e.currentTarget));
    node.querySelector('[data-act="save"]')?.addEventListener("click",async e=>{await saveToggle(item,e.currentTarget);if(mode==="saved")await renderSaved()});
    node.querySelector('[data-act="evidence"]')?.addEventListener("click",()=>openEvidenceDialog(item));
    node.querySelector('form[data-act="organize"]')?.addEventListener("submit",async e=>{
      e.preventDefault();const form=e.currentTarget;const saved=await getSaved();const idx=saved.findIndex(x=>sameWork(x,item));if(idx<0){statusNode.textContent="This source is no longer in the saved library. Save it first, then organize it.";return}
      saved[idx]={...saved[idx],projectId:form.querySelector('[data-field="project"]').value||"",tags:normalizeTags(form.querySelector('[data-field="tags"]').value),note:form.querySelector('[data-field="note"]').value.trim(),updatedAt:Date.now()};
      await chrome.storage.local.set({[STORE_SAVED]:saved});$('libraryStatus').textContent="Saved project, tags, and notes.";await renderSaved();await renderProjectManager();
    });
  }
}

async function render(items){
  currentItems=items;
  $("searchWelcome").hidden=true;
  if(!items.length){
    resultsNode.innerHTML=`<div class="empty"><h3>No matching sources found</h3><p>Try a broader phrase, remove a filter, or search by a paper title or DOI.</p><div class="empty-actions"><button class="secondary" data-empty-action="clear-search">Edit search</button><button class="primary" data-empty-action="reset-filters">Reset filters</button></div></div>`;
    return;
  }
  resultsNode.innerHTML=(await Promise.all(items.map((x,i)=>card(x,i)))).join("");
  await wireCards(resultsNode,items,"search");
}

async function renderSearchPresets(selectedId=""){
  const presets=await getPresets();const select=$("searchPresetSelect");const previous=selectedId||select.value;
  select.innerHTML=`<option value="">Choose a preset…</option>${presets.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}`;
  if(presets.some(p=>p.id===previous))select.value=previous;
  const has=Boolean(select.value);$("applySearchPreset").disabled=!has;$("deleteSearchPreset").disabled=!has;
}
function searchSnapshot(){return {fromYear:$("fromYear").value,rows:Number($("rows").value)||10,sort:$("sort").value,style:$("style").value,oaOnly:$("oaOnly").checked,articlesOnly:$("articlesOnly").checked}}
async function saveCurrentSearchPreset(){
  const name=$("searchPresetName").value.trim();const query=claim.value.trim();const info=$("searchPresetStatus");
  if(!name){info.textContent="Give this preset a short name first.";$("searchPresetName").focus();return}
  if(!query){info.textContent="Enter a topic or DOI before saving a search preset.";claim.focus();return}
  let presets=await getPresets();const duplicate=presets.find(p=>p.name.toLocaleLowerCase()===name.toLocaleLowerCase());
  const row={id:duplicate?.id||uid("preset"),name:name.slice(0,60),query:query.slice(0,240),options:searchSnapshot(),updatedAt:Date.now()};
  if(duplicate)presets=presets.map(p=>p.id===duplicate.id?row:p);else presets.unshift(row);
  presets=presets.slice(0,10);await chrome.storage.local.set({[STORE_PRESETS]:presets});const settings=await getSettings();await publishPreferences({...settings,updatedAt:Date.now()});$("searchPresetName").value="";await renderSearchPresets(row.id);info.textContent=duplicate?"Updated saved search preset.":"Search preset saved on this browser.";
}
async function applySelectedSearchPreset(){
  const id=$("searchPresetSelect").value;const preset=(await getPresets()).find(p=>p.id===id);if(!preset)return;
  claim.value=preset.query||"";const o=preset.options||{};
  if(o.fromYear!==undefined)$("fromYear").value=o.fromYear;if(o.rows)$("rows").value=String(o.rows);if(o.sort)$("sort").value=o.sort;if(o.style)$("style").value=o.style;
  if(typeof o.oaOnly==="boolean")$("oaOnly").checked=o.oaOnly;if(typeof o.articlesOnly==="boolean")$("articlesOnly").checked=o.articlesOnly;
  await persistSettings(searchSnapshot());await switchTab("searchPanel");await search();
}
async function deleteSelectedSearchPreset(){
  const id=$("searchPresetSelect").value;if(!id)return;const presets=(await getPresets()).filter(p=>p.id!==id);await chrome.storage.local.set({[STORE_PRESETS]:presets});const settings=await getSettings();await publishPreferences({...settings,updatedAt:Date.now()});await renderSearchPresets();$("searchPresetStatus").textContent="Saved preset deleted.";
}
function reportEscape(value){return esc(value).replaceAll("`","&#96;")}
async function exportLiteratureReviewReport(){
  const allSources=await getSaved();const projects=await getProjects();const allEvidence=await getEvidence();
  if(!allSources.length&&!allEvidence.length){$("libraryStatus").textContent="Save sources or add evidence before exporting a literature-review report.";return}
  const settings=await getSettings();const selectedProject=$("projectFilter").value;const filteredSources=selectedProject?allSources.filter(x=>x.projectId===selectedProject):allSources;
  const filteredEvidence=selectedProject?allEvidence.filter(x=>x.projectId===selectedProject):allEvidence;
  const projectMap=new Map(projects.map(p=>[p.id,p.name]));const qa=citationQaSummary(filteredSources);
  const citations=await Promise.all(filteredSources.map(item=>formatCitationSmart(normalizedForCitation(item),settings.style||$("style").value||"apa")));
  const label={supports:"Supports",contradicts:"Contradicts",mixed:"Mixed / nuanced",insufficient:"Insufficient information"};
  const counts=Object.fromEntries(["supports","contradicts","mixed","insufficient"].map(k=>[k,filteredEvidence.filter(x=>x.classification===k).length]));
  const sourceRows=filteredSources.map(item=>{
    const audit=assessMetadata(item);const url=safeHttpUrl(item.url)||doiUrl(item.doi);const providerUrl=safeHttpUrl(item.providerUrl);
    return `<tr><td><strong>${reportEscape(item.title||item.display_name||"Untitled")}</strong><div class="small">${reportEscape(authorText(item)||"Unknown author")} · ${reportEscape(item.year||item.publication_year||"n.d.")}</div></td><td>${reportEscape(item.venue||item.publisher||"—")}</td><td>${reportEscape(item.doi||"—")}</td><td>${reportEscape(projectMap.get(item.projectId)||"Unassigned")}</td><td>${audit.score}/${audit.total}<div class="small">${audit.missing.length?`Review: ${reportEscape(audit.missing.join(", "))}`:"Core fields present"}</div></td><td>${item.is_retracted?"Provider returned a retraction flag":"No flag returned"}<div class="small">${reportEscape(item.provider||"Provider not recorded")}${item.metadataRetrievedAt?` · retrieved ${reportEscape(new Date(item.metadataRetrievedAt).toLocaleDateString())}`:""}</div>${providerUrl?`<a href="${reportEscape(providerUrl)}">Provider record</a> · `:""}${url?`<a href="${reportEscape(url)}">Open source</a>`:""}</td><td>${reportEscape(item.note||"—")}</td></tr>`;
  }).join("");
  const evidenceRows=filteredEvidence.map(item=>{
    const url=safeHttpUrl(item.sourceUrl)||(item.sourceDoi?doiUrl(item.sourceDoi):"");
    return `<tr><td>${reportEscape(item.claim)}</td><td><span class="tag ${reportEscape(item.classification)}">${reportEscape(label[item.classification]||item.classification)}</span></td><td><strong>${reportEscape(item.sourceTitle)}</strong>${item.sourceDoi?`<div class="small">DOI: ${reportEscape(item.sourceDoi)}</div>`:""}${url?`<div><a href="${reportEscape(url)}">Open source</a></div>`:""}</td><td>${reportEscape(item.locator||"—")}</td><td>${reportEscape(item.passage||"No passage recorded")}</td><td>${reportEscape(item.notes||"—")}</td></tr>`;
  }).join("");
  const referenceRows=filteredSources.map((item,i)=>`<li>${reportEscape(citations[i])}</li>`).join("");
  const generated=new Date().toLocaleString();const projectTitle=selectedProject?(projectMap.get(selectedProject)||"Selected project") : "All projects";
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SourceCheck Literature Review Report</title><style>
  :root{color-scheme:light;--ink:#19253d;--muted:#6a7890;--line:#dde4f0;--accent:#5865ed;--soft:#f5f7ff}*{box-sizing:border-box}body{margin:0;font:14px/1.65 Inter,Segoe UI,Arial,sans-serif;color:var(--ink);background:radial-gradient(ellipse at 10% 0,#eef0ff,transparent 42%),#f7f9fd}.wrap{max-width:1180px;margin:auto;padding:40px 28px 70px}.hero{padding:30px;border-radius:24px;color:white;background:linear-gradient(120deg,#283a9b,#6957d9 55%,#249d9a);box-shadow:0 18px 50px #3d48a326}.eyebrow{text-transform:uppercase;letter-spacing:.18em;font-size:10px;font-weight:900;opacity:.78}.hero h1{font-size:34px;letter-spacing:-1px;margin:8px 0}.hero p{margin:0;color:#e5eaff}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0 28px}.metric,.section{background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 28px #25345b08}.metric{padding:16px}.metric b{display:block;font-size:25px;letter-spacing:-.7px}.metric span,.small{font-size:11px;color:var(--muted)}.section{padding:22px;margin:18px 0;overflow:hidden}.section h2{margin:0 0 13px;font-size:21px;letter-spacing:-.5px}.section p{color:var(--muted)}table{border-collapse:collapse;width:100%;font-size:12px}th{text-align:left;text-transform:uppercase;letter-spacing:.08em;font-size:10px;color:#687690;background:#f4f6fc}th,td{padding:11px 12px;border-bottom:1px solid #e9edf5;vertical-align:top;overflow-wrap:anywhere}a{color:#4e5fe0}.tag{display:inline-block;padding:3px 8px;border-radius:20px;background:#eef0ff;color:#4e5fe0;font-size:10px;font-weight:800}.tag.supports{background:#e6f8f0;color:#137453}.tag.contradicts{background:#fff0f2;color:#b12d42}.tag.mixed{background:#fff6e3;color:#93610f}.tag.insufficient{background:#edf4ff;color:#285c9f}li{padding:7px 0;margin:0 0 5px;overflow-wrap:anywhere}.note{padding:12px 14px;border-radius:10px;background:#fff8e8;border:1px solid #efdfba;color:#775b21;font-size:12px}.footer{margin-top:25px;color:#8994a8;font-size:11px;text-align:center}@media(max-width:720px){.wrap{padding:20px 12px}.hero{padding:22px}.hero h1{font-size:26px}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.section{padding:14px;overflow:auto}}@media print{body{background:#fff}.wrap{max-width:none;padding:0}.hero,.section,.metric{box-shadow:none;break-inside:avoid}.hero{background:#fff;color:#16223b;border:2px solid #d9deec}.hero p{color:#53617a}.section{break-inside:auto}table{page-break-inside:auto}tr{break-inside:avoid}a{color:inherit;text-decoration:none}.no-print{display:none!important}}
  </style></head><body><main class="wrap"><header class="hero"><div class="eyebrow">SourceCheck · Research export</div><h1>Literature Review Report</h1><p>${reportEscape(projectTitle)} · Generated ${reportEscape(generated)} · Citation style ${reportEscape((settings.style||"apa").toUpperCase())}</p></header>
  <section class="metrics"><div class="metric"><b>${filteredSources.length}</b><span>Saved sources</span></div><div class="metric"><b>${filteredEvidence.length}</b><span>Evidence records</span></div><div class="metric"><b>${qa.needsAttention}</b><span>Metadata/retraction flags to review</span></div><div class="metric"><b>${counts.supports}/${counts.contradicts}/${counts.mixed}/${counts.insufficient}</b><span>Support / contradict / mixed / insufficient</span></div></section>
  <section class="section"><h2>Method and limitations</h2><p>This report compiles user-saved bibliographic metadata and researcher-entered evidence records. Metadata completeness is a field-presence check—not a guarantee of accuracy. Retraction labels reflect provider signals when available. Evidence classifications are the researcher’s judgments; they are not automatic verdicts and should be checked against the original publications.</p><div class="note">Before submission, verify DOI, author list, title, publication details, retraction status, and citation style against the publisher and your institution’s requirements.</div></section>
  <section class="section"><h2>Source inventory & quality review</h2><table><thead><tr><th>Source</th><th>Publication</th><th>DOI</th><th>Project</th><th>Metadata QA</th><th>Provenance & links</th><th>Research notes</th></tr></thead><tbody>${sourceRows||'<tr><td colspan="7">No saved sources in this report scope.</td></tr>'}</tbody></table></section>
  <section class="section"><h2>Evidence matrix</h2><table><thead><tr><th>Claim / question</th><th>Assessment</th><th>Source</th><th>Location</th><th>Passage / finding</th><th>Notes</th></tr></thead><tbody>${evidenceRows||'<tr><td colspan="6">No evidence records in this report scope.</td></tr>'}</tbody></table></section>
  <section class="section"><h2>References</h2><ol>${referenceRows||'<li>No saved references.</li>'}</ol></section><div class="footer">Created locally by SourceCheck. No research content was uploaded to a SourceCheck server. Use your browser’s Print command to save this report as PDF.</div></main></body></html>`;
  const stamp=new Date().toISOString().slice(0,10);download(`sourcecheck-literature-review-${stamp}.html`,"text/html;charset=utf-8",html);$("libraryStatus").textContent=`Exported report with ${filteredSources.length} sources and ${filteredEvidence.length} evidence records. Open the HTML file and use Print → Save as PDF if needed.`;
}

function renderSearchWelcome(){
  $("searchWelcome").hidden=false;
  resultsNode.innerHTML="";
  currentItems=[];
}

async function search(){
  statusNode.classList.remove("toast-error");
  const q=claim.value.trim();if(!q){statusNode.textContent="Enter a claim, topic, title, or DOI first.";claim.focus();return}
  statusNode.textContent="Searching scholarly metadata…";resultsNode.innerHTML="";$("searchWelcome").hidden=true;$("search").disabled=true;$("search").innerHTML="<span class=\"spinner\" aria-hidden=\"true\"></span> Searching…";
  try{
    const opts={fromYear:$("fromYear").value,rows:Number($("rows").value),sort:$("sort").value,oaOnly:$("oaOnly").checked,articlesOnly:$("articlesOnly").checked};
    await persistSettings({...opts,style:$("style").value});
    const r=await searchSources(q,opts);await render(r.items);statusNode.textContent=`${r.items.length} candidate source${r.items.length===1?"":"s"} · ${r.provider}${r.cached?" · cached":""}. Verify the paper before citing.${r.fallbackReason?` ${r.fallbackReason}`:""}${hasCslRuntime()?" · CSL processor active":" · CSL runtime not bundled; citation fallback active"}`;
    await chrome.storage.local.set({sourcecheckClaim:q,sourcecheckLastSearch:Date.now(),sourcecheckAutoSearch:false});
  }catch(e){
    statusNode.classList.add("toast-error");statusNode.textContent=e.message||"Search failed.";
    resultsNode.innerHTML='<div class="empty"><h3>We could not reach the search providers.</h3><p>Check your connection and try again. Your saved library is still available.</p><div class="empty-actions"><button class="primary" data-empty-action="retry-search">Try again</button><button class="secondary" data-empty-action="clear-search">Edit search</button></div></div>';
  }finally{$("search").disabled=false;$("search").innerHTML='<span aria-hidden="true">⌕</span> Find sources'}
}

async function refreshSavedCount(){const saved=await getSaved();$("savedCount").textContent=saved.length}
async function renderSaved(){
  const all=await getSaved();const projectId=$("projectFilter").value;const saved=projectId?all.filter(x=>x.projectId===projectId):all;
  const settings=await getSettings();
  $("libraryView").value=settings.libraryView||"cards";
  document.querySelectorAll("[data-library-column]").forEach(input=>{input.checked=activeLibraryColumns(settings).includes(input.dataset.libraryColumn)});
  if(!saved.length){
    savedNode.innerHTML=all.length
      ? '<div class="empty"><h3>No sources in this folder yet</h3><p>Choose another project or view all saved sources.</p><div class="empty-actions"><button class="secondary" data-empty-action="all-sources">View all sources</button><button class="primary" data-empty-action="manage-projects">Manage folders</button></div></div>'
      : '<div class="empty"><h3>Your research library starts here</h3><p>Save a source from Search, or import a reference collection you already have.</p><div class="empty-actions"><button class="primary" data-empty-action="search">Find sources</button><button class="secondary" data-empty-action="import">Import references</button></div></div>';
    return;
  }
  if((settings.libraryView||"cards")==="table"){await renderSavedTable(saved,settings);return}
  savedNode.innerHTML=(await Promise.all(saved.map((x,i)=>card(x,i,"saved")))).join("");await wireCards(savedNode,saved,"saved");
}
async function renderSavedTable(saved,settings){
  const projects=await getProjects();const projectMap=new Map(projects.map(p=>[p.id,p.name]));
  const columns=activeLibraryColumns(settings);const labels={title:"Title",authors:"Authors",year:"Year",venue:"Publication",doi:"DOI",project:"Project",tags:"Tags",notes:"Notes"};
  const cell=(item,key)=>{const val={title:item.title||item.display_name||"Untitled",authors:authorText(item)||"Unknown author",year:item.year||item.publication_year||"—",venue:item.venue||item.publisher||"—",doi:normalizeDoi(item.doi||item.DOI)||"—",project:projectMap.get(item.projectId)||"Unassigned",tags:(item.tags||[]).join(", ")||"—",notes:item.note||"—"}[key];return key==="title"?`<span class="table-title">${esc(val)}</span>`:key==="doi"&&val!=="—"?`<a class="table-doi" href="${esc(doiUrl(val))}" target="_blank" rel="noopener noreferrer">${esc(val)}</a>`:esc(val)};
  savedNode.innerHTML=`<div class="table-summary"><span>${saved.length} saved source${saved.length===1?"":"s"}</span><span>Choose columns in the left panel · Use Cards to edit tags and notes</span></div><div class="library-table-wrap"><table class="library-table"><thead><tr>${columns.map(k=>`<th scope="col">${labels[k]}</th>`).join("")}<th scope="col">Actions</th></tr></thead><tbody>${saved.map((item,index)=>`<tr data-index="${index}">${columns.map(k=>`<td>${cell(item,k)}</td>`).join("")}<td class="table-actions"><button type="button" data-table-act="citation">Copy citation</button><button type="button" data-table-act="cards">Manage</button>${safeHttpUrl(item.url)?`<a href="${esc(safeHttpUrl(item.url))}" target="_blank" rel="noopener noreferrer">Open</a>`:""}</td></tr>`).join("")}</tbody></table></div>`;
  savedNode.querySelectorAll("tbody tr").forEach(node=>{const item=saved[Number(node.dataset.index)];node.querySelector('[data-table-act="citation"]')?.addEventListener("click",async e=>copy(await formatCitationSmart(normalizedForCitation(item),$("style")?.value||"apa"),e.currentTarget));node.querySelector('[data-table-act="cards"]')?.addEventListener("click",async()=>{await persistSettings({libraryView:"cards"});$("libraryView").value="cards";await renderSaved();const target=[...savedNode.querySelectorAll(".result")].find(cardNode=>sameWork(saved[Number(cardNode.dataset.index)],item));const organize=target?.querySelector(".library-organize");if(organize){organize.open=true;target.scrollIntoView({behavior:"smooth",block:"center"})}});});
}

function switchTab(id){
  document.querySelectorAll(".tab").forEach(x=>{const active=x.dataset.tab===id;x.classList.toggle("active",active);x.setAttribute("aria-selected",String(active));});
  document.querySelectorAll(".panel").forEach(x=>{const active=x.id===id;x.classList.toggle("active",active);x.hidden=!active;});
  if(id==="libraryPanel")renderSaved();
  if(id==="evidencePanel")renderEvidence();
}

async function renderProjectManager(){
  const projects=await getProjects();const filter=$("projectFilter").value;$("projectFilter").innerHTML=`<option value="">All sources</option>${projects.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}`;if(projects.some(p=>p.id===filter))$("projectFilter").value=filter;
  $("projectList").innerHTML=projects.length?projects.map(p=>`<div class="project-row"><span>${esc(p.name)}</span><button type="button" data-delete-project="${esc(p.id)}">Delete folder</button></div>`).join(""):'<p class="muted-text">No folders yet. Add one above to organize sources.</p>';
  $("projectList").querySelectorAll("[data-delete-project]").forEach(btn=>btn.addEventListener("click",async()=>{
    const id=btn.dataset.deleteProject;const project=projects.find(p=>p.id===id);if(!project)return;
    if(!confirm(`Delete the folder “${project.name}”? Sources and evidence will stay but become unassigned.`))return;
    await chrome.storage.local.set({[STORE_PROJECTS]:projects.filter(p=>p.id!==id)});
    const saved=await getSaved();await chrome.storage.local.set({[STORE_SAVED]:saved.map(x=>x.projectId===id?{...x,projectId:""}:x)});
    const ev=await getEvidence();await chrome.storage.local.set({[STORE_EVIDENCE]:ev.map(x=>x.projectId===id?{...x,projectId:""}:x)});
    await renderProjectManager();await renderSaved();await renderEvidence();await renderEvidenceProjectOptions();
  }));
  await renderEvidenceProjectOptions();
}
async function renderEvidenceProjectOptions(selected=""){$("evidenceProject").innerHTML=`<option value="">No project</option>${(await getProjects()).map(p=>`<option value="${esc(p.id)}" ${p.id===selected?"selected":""}>${esc(p.name)}</option>`).join("")}`}

function openEvidenceDialog(item=null,existing=null){
  evidenceForm.reset();$("evidenceRecordId").value=existing?.id||"";$("evidenceDialogTitle").textContent=existing?"Edit evidence record":"Record evidence";
  $("evidenceClaim").value=existing?.claim||(claim.value.trim()||"");
  $("evidenceSourceTitle").value=existing?.sourceTitle||(item?.title||item?.display_name||"");
  $("evidenceDoi").value=existing?.sourceDoi||(normalizeDoi(item?.doi||item?.DOI)||"");
  $("evidenceUrl").value=existing?.sourceUrl||(safeHttpUrl(item?.open_access?.oa_url)||doiUrl(item?.doi)||safeHttpUrl(item?.url)||"");
  $("evidenceClass").value=existing?.classification||"";$("evidencePassage").value=existing?.passage||"";$("evidenceLocator").value=existing?.locator||"";$("evidenceNotes").value=existing?.notes||"";
  renderEvidenceProjectOptions(existing?.projectId||item?.projectId||"").then(()=>{if(!evidenceDialog.open)evidenceDialog.showModal()});
}

evidenceForm.addEventListener("submit",async e=>{
  e.preventDefault();
  const previousId=$("evidenceRecordId").value;const old=previousId?(await getEvidence()).find(x=>x.id===previousId):null;
  const sourceDoi=normalizeDoi($("evidenceDoi").value);const sourceUrl=safeHttpUrl($("evidenceUrl").value)||(sourceDoi?doiUrl(sourceDoi):"");
  $("evidenceUrl").setCustomValidity(sourceDoi||sourceUrl?"":"Please add a valid source URL or DOI so this evidence can be traced.");
  if(!evidenceForm.reportValidity())return;
  const row={id:previousId||uid("evidence"),claim:$("evidenceClaim").value.trim(),sourceTitle:$("evidenceSourceTitle").value.trim(),sourceDoi,sourceUrl,classification:$("evidenceClass").value,passage:$("evidencePassage").value.trim(),locator:$("evidenceLocator").value.trim(),projectId:$("evidenceProject").value||"",notes:$("evidenceNotes").value.trim(),createdAt:old?.createdAt||Date.now(),updatedAt:Date.now()};
  if(!row.claim||!row.sourceTitle||!row.classification){return}
  let rows=await getEvidence();const index=rows.findIndex(x=>x.id===row.id);if(index>=0)rows[index]=row;else rows.unshift(row);
  await chrome.storage.local.set({[STORE_EVIDENCE]:rows});evidenceDialog.close();await renderEvidence();switchTab("evidencePanel");
});
$("evidenceUrl").addEventListener("input",()=>$("evidenceUrl").setCustomValidity(""));$("evidenceDoi").addEventListener("input",()=>$("evidenceUrl").setCustomValidity(""));
$("addEvidenceManually").addEventListener("click",()=>openEvidenceDialog());$("closeEvidenceDialog").addEventListener("click",()=>evidenceDialog.close());$("cancelEvidence").addEventListener("click",()=>evidenceDialog.close());
evidenceDialog.addEventListener("click",e=>{if(e.target===evidenceDialog)evidenceDialog.close()});

const classLabels={supports:"Supports claim",contradicts:"Contradicts claim",mixed:"Mixed / nuanced",insufficient:"Insufficient information"};
async function renderEvidence(){
  const all=await getEvidence();$("evidenceCount").textContent=all.length;
  const counts=Object.fromEntries(["supports","contradicts","mixed","insufficient"].map(k=>[k,all.filter(x=>x.classification===k).length]));
  $("evidenceStats").innerHTML=`<span class="stat-pill">Total ${all.length}</span>${Object.entries(classLabels).map(([k,v])=>`<span class="stat-pill">${esc(v)}: ${counts[k]}</span>`).join("")}`;
  const filter=$("evidenceFilter").value;const rows=filter==="all"?all:all.filter(x=>x.classification===filter);
  if(!rows.length){
    evidenceNode.innerHTML=all.length
      ? '<div class="empty"><h3>No records match this filter</h3><p>Switch back to all classifications to see every evidence record.</p><div class="empty-actions"><button class="secondary" data-empty-action="reset-evidence-filter">Show all evidence</button></div></div>'
      : '<div class="empty"><h3>Build your first evidence record</h3><p>Connect a research claim to a source, your assessment, and the passage you reviewed.</p><div class="empty-actions"><button class="primary" data-empty-action="add-evidence">Create evidence record</button><button class="secondary" data-empty-action="search">Find a source first</button></div></div>';
    return;
  }
  const projects=await getProjects();const projectMap=new Map(projects.map(p=>[p.id,p.name]));
  evidenceNode.innerHTML=rows.map((x,i)=>{
    const sourceUrl=safeHttpUrl(x.sourceUrl)||(x.sourceDoi?doiUrl(x.sourceDoi):"");
    return `<article class="evidence-record" data-index="${i}"><div class="signals"><span class="classification ${esc(x.classification)}">${esc(classLabels[x.classification]||x.classification)}</span>${x.projectId&&projectMap.has(x.projectId)?`<span class="tag project-tag">${esc(projectMap.get(x.projectId))}</span>`:""}</div>
      <h3>${esc(x.claim)}</h3><a class="evidence-source" href="${esc(sourceUrl||"#")}" ${sourceUrl?'target="_blank" rel="noopener noreferrer"':"aria-disabled=\"true\""}>${esc(x.sourceTitle)}${x.sourceDoi?` · DOI ${esc(x.sourceDoi)}`:""}</a>
      ${x.locator?`<div class="evidence-meta">Location: ${esc(x.locator)}</div>`:""}${x.passage?`<div class="passage">${esc(x.passage)}</div>`:'<div class="passage muted-text">No passage recorded yet. Edit this entry to add the relevant text or finding.</div>'}
      ${x.notes?`<div class="evidence-notes"><b>Research notes:</b> ${esc(x.notes)}</div>`:""}<div class="evidence-meta">Updated ${new Date(x.updatedAt||x.createdAt||Date.now()).toLocaleDateString()}</div>
      <div class="evidence-actions"><button data-act="edit-evidence">Edit</button><button data-act="copy-evidence">Copy record</button><button data-act="delete-evidence">Delete</button>${sourceUrl?`<a href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">Open source</a>`:""}</div>
    </article>`;
  }).join("");
  for(const node of evidenceNode.querySelectorAll(".evidence-record")){
    const row=rows[Number(node.dataset.index)];
    node.querySelector('[data-act="edit-evidence"]')?.addEventListener("click",()=>openEvidenceDialog(null,row));
    node.querySelector('[data-act="copy-evidence"]')?.addEventListener("click",e=>copy([`Claim: ${row.claim}`,`Assessment: ${classLabels[row.classification]||row.classification}`,`Source: ${row.sourceTitle}`,row.sourceDoi?`DOI: ${row.sourceDoi}`:"",row.sourceUrl?`URL: ${row.sourceUrl}`:"",row.locator?`Location: ${row.locator}`:"",row.passage?`Passage: ${row.passage}`:"",row.notes?`Notes: ${row.notes}`:""].filter(Boolean).join("\n"),e.currentTarget));
    node.querySelector('[data-act="delete-evidence"]')?.addEventListener("click",async()=>{if(!confirm("Delete this evidence record?"))return;const latest=await getEvidence();await chrome.storage.local.set({[STORE_EVIDENCE]:latest.filter(x=>x.id!==row.id)});await renderEvidence()});
  }
}

function mergeProjects(existing,incoming){
  const result=[...existing];const byName=new Map(existing.map(p=>[p.name.toLocaleLowerCase(),p]));const idMap=new Map();
  for(const raw of incoming||[]){const name=String(raw.name||"").trim();if(!name)continue;let item=byName.get(name.toLocaleLowerCase());if(!item){item={...raw,id:raw.id||uid("project"),name,createdAt:raw.createdAt||Date.now()};result.push(item);byName.set(name.toLocaleLowerCase(),item)}if(raw.id)idMap.set(raw.id,item.id)}
  return {projects:result,idMap};
}
async function importReferences(text,format,label="import"){
  let parsed=[];let incomingProjects=[],incomingEvidence=[];
  try{
    if(format==="json"){
      const data=JSON.parse(text);if(Array.isArray(data))parsed=data;else{parsed=data.sources||data.items||[];incomingProjects=data.projects||[];incomingEvidence=data.evidence||[]}
    }else if(format==="ris")parsed=parseRIS(text);else parsed=parseBibTeX(text);
  }catch(error){$("libraryStatus").textContent=`Could not parse ${label}: ${error.message}`;return}
  if(!Array.isArray(parsed)||(!parsed.length&&!incomingProjects.length&&!incomingEvidence.length)){$("libraryStatus").textContent="No records were recognized. Check that the file is valid BibTeX, RIS, or SourceCheck JSON.";return}
  const saved=await getSaved();const merged=mergeReferences(saved,parsed);
  let projects=await getProjects();let idMap=new Map();if(incomingProjects.length){const r=mergeProjects(projects,incomingProjects);projects=r.projects;idMap=r.idMap}
  if(incomingProjects.length){merged.items=merged.items.map(item=>idMap.has(item.projectId)?{...item,projectId:idMap.get(item.projectId)}:item)}
  await chrome.storage.local.set({[STORE_SAVED]:merged.items,[STORE_PROJECTS]:projects});
  if(incomingEvidence.length){const old=await getEvidence();const byId=new Map(old.map(x=>[x.id,x]));for(const item of incomingEvidence){const row={...item,id:item.id||uid("evidence"),projectId:idMap.get(item.projectId)||item.projectId||""};byId.set(row.id,row)}await chrome.storage.local.set({[STORE_EVIDENCE]:[...byId.values()]})}
  await renderProjectManager();await renderSaved();await refreshSavedCount();await renderEvidence();
  $("libraryStatus").textContent=`Imported ${merged.added} new source${merged.added===1?"":"s"} from ${label}; ${merged.items.length} sources in library. Duplicate records were merged.`;
}

$("importReferences").addEventListener("click",()=>$("importFile").click());
$("importFile").addEventListener("change",async e=>{const file=e.target.files?.[0];if(!file)return;const text=await file.text();const ext=file.name.split(".").pop().toLowerCase();const format=ext==="ris"?"ris":ext==="json"?"json":ext==="txt"?( /^\s*TY\s{2}-/m.test(text)?"ris":"bib"):"bib";await importReferences(text,format,file.name);e.target.value=""});
$("importPasted").addEventListener("click",async()=>{const text=$("importText").value.trim();if(!text){$("libraryStatus").textContent="Paste one or more records first.";return}await importReferences(text,$("importTextFormat").value,"pasted text");});
$("exportLibrary").addEventListener("click",async()=>{const saved=await getSaved();const projects=await getProjects();const evidence=await getEvidence();const format=$("exportFormat").value;let filename,content,type;
  if(format!=="json"&&!saved.length){$("libraryStatus").textContent="No saved sources to export in that format. Choose Full backup (.json) to include project folders and evidence records.";return}
  if(format==="json"&&!saved.length&&!projects.length&&!evidence.length){$("libraryStatus").textContent="Your library is empty; there is nothing to export.";return}
  if(format==="bib"){filename="sourcecheck-library.bib";content=exportBibTeXLibrary(saved);type="application/x-bibtex;charset=utf-8"}
  else if(format==="ris"){filename="sourcecheck-library.ris";content=exportRISLibrary(saved);type="application/x-research-info-systems;charset=utf-8"}
  else if(format==="csv"){filename="sourcecheck-library.csv";content=exportLibraryCSV(saved,new Map(projects.map(p=>[p.id,p.name])));type="text/csv;charset=utf-8"}
  else{filename="sourcecheck-backup.json";content=exportLibraryJSON(saved,projects,evidence);type="application/json;charset=utf-8"}
  download(filename,type,content);$("libraryStatus").textContent=`Exported ${saved.length} source${saved.length===1?"":"s"}, ${projects.length} project${projects.length===1?"":"s"}, and ${evidence.length} evidence record${evidence.length===1?"":"s"} as ${format.toUpperCase()}.`;
});

function csvFromRows(rows){const cell=value=>{let v=String(value??"");if(/^[\t\r\n ]*[=+\-@]/.test(v))v="'"+v;return `"${v.replaceAll('"','""')}"`};return `\uFEFF${rows.map(row=>row.map(cell).join(",")).join("\r\n")}`}
$("exportEvidenceCsv").addEventListener("click",async()=>{const rows=await getEvidence();const projects=await getProjects();const projectMap=new Map(projects.map(p=>[p.id,p.name]));if(!rows.length){$("evidenceStats").insertAdjacentHTML("beforeend",'<span class="stat-pill">Nothing to export yet</span>');return}download("sourcecheck-evidence-matrix.csv","text/csv;charset=utf-8",csvFromRows([["Claim","Classification","Source title","DOI","Source URL","Passage","Locator","Project","Notes"],...rows.map(x=>[x.claim,classLabels[x.classification]||x.classification,x.sourceTitle,x.sourceDoi,x.sourceUrl,x.passage,x.locator,projectMap.get(x.projectId)||"",x.notes])]));});
$("exportEvidenceJson").addEventListener("click",async()=>{const rows=await getEvidence();const projects=await getProjects();download("sourcecheck-evidence-matrix.json","application/json;charset=utf-8",JSON.stringify({schemaVersion:1,exportedAt:new Date().toISOString(),projects,evidence:rows},null,2));});

$("createProjectForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("newProjectName").value.trim();if(!name)return;const projects=await getProjects();if(projects.some(p=>p.name.toLocaleLowerCase()===name.toLocaleLowerCase())){$("libraryStatus").textContent="A project with that name already exists.";return}projects.push({id:uid("project"),name,createdAt:Date.now()});await chrome.storage.local.set({[STORE_PROJECTS]:projects});$("newProjectName").value="";await renderProjectManager();await renderSaved();$("libraryStatus").textContent=`Created project folder “${name}”.`});
$("projectFilter").addEventListener("change",renderSaved);$("evidenceFilter").addEventListener("change",renderEvidence);

async function load(){
  const saved=await storage();if(saved.sourcecheckClaim)claim.value=saved.sourcecheckClaim;
  let s=await loadSyncedPreferences(saved.sourcecheckSettings||{});appliedTheme(s.theme||"light");
  if(s.fromYear)$("fromYear").value=s.fromYear;if(s.rows)$("rows").value=String(s.rows);if(s.sort)$("sort").value=s.sort;if(s.style)$("style").value=s.style;if(typeof s.oaOnly==="boolean")$("oaOnly").checked=s.oaOnly;if(typeof s.articlesOnly==="boolean")$("articlesOnly").checked=s.articlesOnly;
  await renderSearchPresets();
  await refreshSavedCount();await renderProjectManager();await renderSaved();await renderEvidence();
  if(new URLSearchParams(location.search).get("demo")==="1"){
    claim.value="social media adolescent sleep";const demo=[{id:"https://openalex.org/W-demo-1",title:"Social media use and adolescent sleep patterns",authorships:[{author:{display_name:"A. Rivera"}},{author:{display_name:"J. Chen"}}],year:2025,venue:"Journal of Adolescent Health",doi:"10.1234/demo.2025.01",cited_by_count:84,open_access:{is_oa:true,oa_url:"https://example.org"},type:"article",is_retracted:false,url:"https://openalex.org"},{id:"https://openalex.org/W-demo-2",title:"Digital media exposure and sleep duration in teenagers",authorships:[{author:{display_name:"M. Santos"}}],year:2024,venue:"Sleep Medicine",doi:"10.1234/demo.2024.02",cited_by_count:31,open_access:{is_oa:false},type:"article",is_retracted:false,url:"https://openalex.org"}];await render(demo);statusNode.textContent=`2 candidate sources · CSL ${hasCslRuntime()?"processor active":"fallback active"}. Demo records are illustrative only.`;return;
  }
  if(saved.sourcecheckAutoSearch&&claim.value.trim())search();
  else renderSearchWelcome();
  const {sourcecheckOnboardingComplete}=await chrome.storage.local.get("sourcecheckOnboardingComplete");
  if(!sourcecheckOnboardingComplete)openTour(0);
}

let tourIndex=0;
function openTour(index=0){
  tourIndex=Math.max(0,Math.min(2,index));
  document.querySelectorAll("[data-tour-page]").forEach(page=>page.classList.toggle("active",Number(page.dataset.tourPage)===tourIndex));
  document.querySelectorAll("[data-tour-dot]").forEach(dot=>dot.classList.toggle("active",Number(dot.dataset.tourDot)===tourIndex));
  $("tourBack").disabled=tourIndex===0;
  $("tourNext").innerHTML=tourIndex===2?'Finish & start searching <span aria-hidden="true">→</span>':'Next <span aria-hidden="true">→</span>';
  if(!$ ("onboardingDialog").open)$("onboardingDialog").showModal();
}
async function finishTour(){await chrome.storage.local.set({sourcecheckOnboardingComplete:true});$("onboardingDialog").close();}
$("tourNext").addEventListener("click",async()=>{if(tourIndex<2)openTour(tourIndex+1);else{await finishTour();switchTab("searchPanel");claim.focus()}});
$("tourBack").addEventListener("click",()=>{if(tourIndex>0)openTour(tourIndex-1)});
$("skipTour").addEventListener("click",finishTour);
$("closeTour").addEventListener("click",finishTour);
$("openTour").addEventListener("click",()=>openTour(0));
$("footerTour").addEventListener("click",()=>openTour(0));
$("onboardingDialog").addEventListener("click",e=>{if(e.target===$("onboardingDialog"))finishTour()});
$("onboardingDialog").addEventListener("cancel",e=>{e.preventDefault();finishTour()});

// Suggestion chips and helpful empty-state actions keep first-run flows clickable.
document.addEventListener("click",async e=>{
  const suggestion=e.target.closest("[data-query]");
  if(suggestion){claim.value=suggestion.dataset.query;claim.focus();await search();return;}
  const action=e.target.closest("[data-empty-action]");if(!action)return;
  switch(action.dataset.emptyAction){
    case "search": switchTab("searchPanel");claim.focus();break;
    case "import": switchTab("libraryPanel");$("importFile").click();break;
    case "manage-projects": switchTab("libraryPanel");$("newProjectName").focus();document.querySelector("#createProjectForm")?.scrollIntoView({block:"nearest"});break;
    case "all-sources": $("projectFilter").value="";await renderSaved();break;
    case "add-evidence": openEvidenceDialog();break;
    case "reset-evidence-filter": $("evidenceFilter").value="all";await renderEvidence();break;
    case "clear-search": claim.focus();break;
    case "retry-search": await search();break;
    case "reset-filters": $("fromYear").value="";$("oaOnly").checked=false;$("articlesOnly").checked=true;$("sort").value="relevance";await search();break;
  }
});

$("search").addEventListener("click",search);$("clear").addEventListener("click",async()=>{claim.value="";resultsNode.innerHTML="";statusNode.textContent="";statusNode.classList.remove("toast-error");await chrome.storage.local.remove(["sourcecheckClaim","sourcecheckAutoSearch"]);renderSearchWelcome()});claim.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key==="Enter")search()});
$("style").addEventListener("change",async()=>{await persistSettings({style:$("style").value});if(currentItems.length)render(currentItems)});
$("toggleTheme").addEventListener("click",async()=>{const current=await getSettings();const next=document.documentElement.dataset.theme==="dark"?"light":"dark";const updated=await persistSettings({theme:next});appliedTheme(updated.theme);});
$("libraryView").addEventListener("change",async()=>{await persistSettings({libraryView:$("libraryView").value});await renderSaved()});
document.querySelectorAll("[data-library-column]").forEach(input=>input.addEventListener("change",async()=>{const chosen=[...document.querySelectorAll("[data-library-column]:checked")].map(x=>x.dataset.libraryColumn);if(!chosen.length){input.checked=true;return}await persistSettings({libraryColumns:chosen});await renderSaved()}));
$("saveSearchPreset").addEventListener("click",saveCurrentSearchPreset);$("applySearchPreset").addEventListener("click",applySelectedSearchPreset);$("deleteSearchPreset").addEventListener("click",deleteSelectedSearchPreset);$("searchPresetSelect").addEventListener("change",()=>{const has=Boolean($("searchPresetSelect").value);$("applySearchPreset").disabled=!has;$("deleteSearchPreset").disabled=!has});
$("openWorkspace").addEventListener("click",()=>chrome.tabs.create({url:chrome.runtime.getURL("dashboard.html")}));$("openOptions").addEventListener("click",()=>chrome.runtime.openOptionsPage());document.querySelectorAll(".tab").forEach(t=>t.addEventListener("click",()=>switchTab(t.dataset.tab)));
$("exportReviewReport").addEventListener("click",exportLiteratureReviewReport);
document.addEventListener("keydown",e=>{
  if(document.querySelector("dialog[open]"))return;
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&["1","2","3"].includes(e.key)){e.preventDefault();switchTab(({1:"searchPanel",2:"libraryPanel",3:"evidencePanel"})[e.key]);return}
  if(e.key==="/"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){const active=document.activeElement;const typing=active&&(active.matches("input,textarea,select,[contenteditable=true]")||active.isContentEditable);if(!typing){e.preventDefault();switchTab("searchPanel");claim.focus()}}
});
load();
try{globalThis.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change",async()=>{const s=await getSettings();if(s.theme==="system")appliedTheme("system")})}catch{}
