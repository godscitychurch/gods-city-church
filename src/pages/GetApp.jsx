import * as api from '@api'
import { installed, useLoad } from '../ui.jsx'
import { Gate } from './SignIn.jsx'

const APK = '/gods-city.apk'
// The website answers with its first page when a file is missing, so look at what came back.
const hasApk = async () => { if (api.demo) return true; const r = await fetch(APK, { method: 'HEAD', cache: 'no-store' }); return r.ok && !(r.headers.get('content-type') || '').includes('html') }

export function GetApp() {
  const apk = useLoad(hasApk), iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const forAndroid = <section key="android"><h2>Android phone</h2>{apk.data ? <><div className="actions"><a className="get" href={APK} download={api.demo ? undefined : 'gods-city.apk'} onClick={e => api.demo && e.preventDefault()}>Download for Android</a></div>
    <ol className="steps"><li>When the download finishes, open the file <b>gods-city.apk</b>.</li><li>If the phone says it cannot install apps from this source, press <b>Settings</b>, allow it, and go back.</li><li>Press <b>Install</b>.</li></ol></>
    : <ol className="steps"><li>Open this page in <b>Chrome</b>.</li><li>Press the three dots at the top.</li><li>Press <b>Add to Home screen</b>, then <b>Install</b>.</li></ol>}</section>
  const forIphone = <section key="iphone"><h2>iPhone or iPad</h2><ol className="steps"><li>Open this page in <b>Safari</b>.</li><li>Press the <b>Share</b> button, the square with an arrow pointing up. If you do not see it, press the three dots first.</li><li>Scroll down and press <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open the app from its new icon and sign in once.</li></ol></section>
  return <Gate line="Put the church app on your phone."><h2>Get the app</h2>{installed() ? <p>You are using the app now.</p> : iphone ? [forIphone, forAndroid] : [forAndroid, forIphone]}
    <div><button className="plain" onClick={() => { location.hash = 'home' }}>Open the church app here</button></div></Gate>
}
