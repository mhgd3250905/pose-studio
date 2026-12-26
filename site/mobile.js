// v4r4 手机 / 触屏模式（mobile.js）
// 思路：把「选」和「转」分开，手指不用点准任何小东西。
//   点身体任意一段（加粗的命中范围）或小人图 = 选中；选中后单指在画面任何地方拖 = 转它；双指拧 = 绕肢体自身转；
//   没选中时单指拖 = 转视角，双指 = 缩放/平移；点空白 = 取消选中。拖手脚模式下拖点在手指上方约 2 cm，带放大镜。
// 只在 html.m-on 时生效；电脑端（m-off）不碰任何东西。所有新 DOM 带 .m-ui，电脑端 display:none。
import * as THREE from 'three';
import { hasWardrobeEntry, mountWardrobe } from './wardrobe-ui.js';
import { localStorage, isNextStudio } from './studio-state.js';

const QS = new URLSearchParams(location.search);
const online = !!window.__STUDIO_ONLINE__;
const root = document.documentElement, app = document.getElementById('app');
const $ = id => document.getElementById(id);
const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } } };
const V3 = THREE.Vector3;
const IK_OFF = 96;          // 拖手脚：拖点在手指上方约 2 cm（手机上 1 CSS px ≈ 0.16–0.2 mm）
const FINE = 0.25;          // 「细」：灵敏度 1/4
const ORBIT_K = 0.0085;     // 单指转视角 rad/px
const TAP_PX = 9;   // 没移动就算点（不限时长：慢机器上按下/抬起间隔可能很长，长按也当点选）
const RAD = { pelvis: .13, spineLower: .12, spineUpper: .12, torso: .13, neck: .06, head: .11, leftScapula: .06, rightScapula: .06,
  leftUpperArm: .06, rightUpperArm: .06, leftForearm: .052, rightForearm: .052, leftHand: .06, rightHand: .06,
  leftThigh: .085, rightThigh: .085, leftShin: .065, rightShin: .065, leftFoot: .065, rightFoot: .065, leftToe: .043, rightToe: .043 };

function autoWant() { return innerWidth < 820 || (matchMedia('(pointer:coarse)').matches && innerWidth < 1024); }
function forced() { const q = QS.get('mobile'); if (q === '1') return true; if (q === '0') return false; const p = LS.get('ps4-mobile'); if (p === '1') return true; if (p === '0') return false; return null; }
const want = () => { const f = forced(); return f == null ? autoWant() : f; };

const MOB = { on: false, sel: null, fine: false, fineLatch: false, drawer: true, tab: 'skel', ready: false, clean: false };
let M = null, PS = null;
const ICO = n => `<svg class="i"><use href="#i-${n}"/></svg>`;

/* ---------- DOM ---------- */
function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function buildDom(wardrobe, hasHair, artCatalog) {
  const showStyleTab = isNextStudio || wardrobe || hasHair;
  const main = app.querySelector('main');
  app.insertBefore(el(`<header id="mTop" class="m-ui">
    <button id="mMenuBtn" class="mb" aria-label="菜单">${ICO('menu')}</button>
    <button id="mDoc" class="m-doc" aria-label="姿势名称"><span id="mDocName">未命名姿势</span><i id="mDirty" hidden></i></button>
    <button id="mUndo" class="mb" aria-label="撤销" disabled>${ICO('undo')}</button>
    <button id="mRedo" class="mb" aria-label="重做" disabled>${ICO('redo')}</button>
    <button id="mShareBtn" class="mb" aria-label="分享码">${ICO('qr')}</button>
    <button id="mSave" class="m-prim" aria-label="${online ? '存本机姿势库' : '保存'}">${ICO('save')}<span>${online ? '存本机' : '保存'}</span></button>
  </header>`), main);
  const stage = $('stage');
  stage.append(el(`<div id="mViews" class="m-ui m-ov">
      <button data-mv="front">正</button><button data-mv="left">侧</button><button data-mv="top">俯</button><button data-mv="q34">3/4</button>
      <button id="mFit" aria-label="对准">${ICO('focus')}</button></div>`));
  stage.append(el(`<button id="mPhotoBtn" class="m-ui m-ov" aria-label="拍照出图">${ICO('camera')}</button>`));
  if (isNextStudio) stage.append(el(`<button id="mPosePick" class="m-ui m-ov" aria-label="切换姿势">${ICO('person')}姿势</button>`));
  stage.append(el(`<button id="mCleanBtn" class="m-ui m-ov" aria-label="纯净预览（隐藏骨骼与选中高亮）">${ICO('eye-off')}</button>`));
  stage.append(el(`<div id="mMode" class="m-ui m-ov"><button data-mm="rotate" class="on">${ICO('rotate')}<span>旋转</span></button><button data-mm="ik">${ICO('ik')}<span>拖手脚</span></button></div>`));
  stage.append(el(`<button id="mFine" class="m-ui" aria-label="细调：按住时灵敏度 1/4，轻点一下锁定">细</button>`));
  document.body.append(el(`<div id="mBubble" class="m-ui" hidden><b></b><span></span><output></output><small></small></div>`));
  stage.append(el(`<div id="mLoupe" class="m-ui" hidden><canvas width="264" height="264"></canvas><i></i></div>`));
  stage.append(el(`<div id="mCursor" class="m-ui" hidden></div>`));
  stage.append(el(`<div id="mGest" class="m-ui m-ov" hidden></div>`));
  app.append(el(`<section id="mDrawer" class="m-ui">
    <div id="mHandle" aria-label="展开/收起"><i></i></div>
    <div class="m-dh">
      <div class="m-sel"><div class="m-sel-row"><i class="m-dot" id="mSelDot"></i><b id="mSelName">未选中</b></div><small id="mSelHint">点骨架或身体选部位</small></div>
      <div id="mSide" class="m-seg" hidden><button data-s="child" class="on">转上身</button><button data-s="parent">转下身</button></div>
      <button id="mCollapse" class="mb" aria-label="收起">${ICO('chevron-down')}</button>
    </div>
    <nav id="mTabs" role="tablist" aria-label="底部功能菜单">
      <button role="tab" data-mtab="skel" aria-selected="true" class="on">${ICO('skel')}<span>骨架</span></button>
      <button role="tab" data-mtab="tune" aria-selected="false">${ICO('sliders')}<span>微调</span><i class="m-tbadge" id="mTuneBadge" hidden></i></button>
      <button role="tab" data-mtab="tool" aria-selected="false">${ICO('tools')}<span>工具</span></button>
      ${showStyleTab ? `<button id="mWardrobeTab" role="tab" data-mtab="wardrobe" aria-selected="false" aria-controls="mPaneWardrobe">${ICO('shirt')}<span>造型</span></button>` : ''}
    </nav>
    <div id="mBody">
      <div id="mPaneSkel" class="m-pane on">
        <div class="m-rig-card">
          <span class="m-rig-side r" aria-hidden="true">右</span>
          <span class="m-rig-side l" aria-hidden="true">左</span>
          <div id="mMap" class="m-map"></div>
          <div class="m-rig-leg" aria-hidden="true"><span><i></i>原样</span><span><i class="mv"></i>已改</span><span><i class="sl"></i>选中</span></div>
          <button id="mGoTune" class="m-rig-go" hidden><span id="mGoTuneTxt">微调</span>${ICO('chevron-right')}</button>
          <span id="mRigTip" class="m-rig-tip">点节点选部位</span>
        </div>
      </div>
      <div id="mPaneTune" class="m-pane" hidden>
        <div id="mTuneEmpty" class="m-empty-card">
          <div class="m-empty-ic">${ICO('skel')}</div>
          <b>尚未选中关节</b>
          <small>在骨架图或 3D 画面点选任意部位后，可在此精确调节 X / Y / Z 角度。</small>
          <button id="mToSkel" class="m-pill-btn">${ICO('skel')}<span>去骨架选择</span></button>
        </div>
        <div id="mTuneMain" hidden>
          <div id="mChestCard" class="m-card m-chest-card" hidden>
            <div class="m-chest-h"><b>胸背 顶起 ↕ 下沉</b><small>联动脊柱+肩胛 · 锁手脚</small></div>
            <div class="m-chest-bar"><button type="button" id="mChestDown">沉胸</button><input type="range" id="mChestRng" min="-100" max="100" step="1" value="0" aria-label="胸背顶起或下沉"><button type="button" id="mChestUp">顶背</button></div>
          </div>
          ${M.scapula03 ? `<div id="mScapCard" class="m-card m-chest-card" hidden>
            <div class="m-chest-h"><b>肩胛滑动</b><small id="mScapValue"></small><button type="button" class="gb sm" id="mScapReset" aria-label="肩胛回到中立">回中</button></div>
            <div class="m-chest-bar">
              <button type="button" id="mScapDown">夹背下沉</button>
              <input type="range" id="mScapRng" min="-100" max="100" step="1" value="0" aria-label="肩胛滑动">
              <button type="button" id="mScapUp">展肩推高</button>
            </div>
          </div>` : ''}
          <div id="mHandCard" class="m-card m-rows" hidden>
            <label class="m-field"><span>手型</span><span class="m-selbox"><span id="mHandShapeTxt">张开</span>${ICO('chevron-down')}<select id="mHandShape"></select></span></label>
          </div>
          <div id="mContactCard" class="m-card m-contact-card" hidden>
            <div class="m-contact-h"><b>接地与撑地</b><span class="ct-badge"><i id="mContactDot" class="cf-dot" data-tone="air"></i><small id="mContactStat"></small></span></div>
            <div class="m-contact-btns">
              <button type="button" id="mContactPlant" class="ct-primary">平掌撑地</button>
              <button type="button" id="mContactFocus">贴地特写</button>
              <button type="button" id="mContactPin">固定撑地</button>
            </div>
          </div>
          <div id="mFaceCard" class="m-card m-face-card" hidden>
            <div class="m-face-h"><b>漫画表情</b><small>眼型 / 嘴型 / 眉型</small></div>
            <div id="mFaceTunePresets" class="m-face-grid"></div>
            <div class="m-rows m-face-sels">
              <label class="m-field"><span>眼型</span><span class="m-selbox"><span id="mFaceTuneEyeTxt">豆豆眼</span>${ICO('chevron-down')}<select id="mFaceTuneEye"></select></span></label>
              <label class="m-field"><span>嘴型</span><span class="m-selbox"><span id="mFaceTuneMouthTxt">无嘴</span>${ICO('chevron-down')}<select id="mFaceTuneMouth"></select></span></label>
              <label class="m-field"><span>眉型</span><span class="m-selbox"><span id="mFaceTuneBrowTxt">平眉</span>${ICO('chevron-down')}<select id="mFaceTuneBrow"></select></span></label>
            </div>
          </div>
          <div id="mSl" class="m-card m-sl-card"></div>
          <div class="m-act-row" id="mActs">
            <button id="mReset">${ICO('reset')}<span>复位此关节</span></button>
            <button id="mOther">${ICO('flip')}<span>复制到另一侧</span></button>
          </div>
        </div>
      </div>
      <div id="mPaneTool" class="m-pane" hidden>
        <div class="m-tool-grid">
          <button id="mPhotoTool" class="accent">${ICO('camera')}<span>拍照</span></button>
          <button id="mGround">${ICO('ground')}<span>贴地</span></button>
          <button id="mMirror">${ICO('flip')}<span>镜像</span></button>
          <button id="mResetAll">${ICO('reset')}<span>重置</span></button>
        </div>
        <div class="m-card m-cam-card">
          <div class="m-cam-h"><b>镜头移动</b><small>点按或长按 · 双指也可平移</small></div>
          <div class="m-cam-row">
            <button type="button" data-mcpan="left" aria-label="镜头左移">${ICO('chevron-left')}</button>
            <button type="button" data-mcpan="up" aria-label="镜头上移">${ICO('chevron-up')}</button>
            <button type="button" id="mCamFit" aria-label="居中对准">${ICO('focus')}</button>
            <button type="button" data-mcpan="down" aria-label="镜头下移">${ICO('chevron-down')}</button>
            <button type="button" data-mcpan="right" aria-label="镜头右移">${ICO('chevron-right')}</button>
            <i class="m-cam-sep"></i>
            <button type="button" data-mczoom="-1" aria-label="镜头拉远">${ICO('minus')}</button>
            <button type="button" data-mczoom="1" aria-label="镜头拉近">${ICO('plus')}</button>
          </div>
          <div class="m-cam-lens">
            <div class="m-cam-floor-row">
              <button type="button" id="mFloorCamBtn" class="m-chip">地面仰拍</button>
              <button type="button" id="mFloorPlaceBtn" class="m-chip">摆机位</button>
              <button type="button" id="mBulletBtn" class="m-chip">子弹时间</button>
            </div>
            <div class="m-art-seg m-lens-seg" id="mLensSeg">
              ${(M.cameraRig?.LENS_CATALOG || []).map(l => `<button type="button" data-mlens="${l.id}">${l.short}</button>`).join('')}
            </div>
            <div class="m-art-seg m-roll-seg" id="mRollSeg">
              <button type="button" data-mroll="-15">斜拍 -15°</button>
              <button type="button" data-mroll="0" class="on">水平 0°</button>
              <button type="button" data-mroll="15">斜拍 +15°</button>
            </div>
          </div>
        </div>
        <div class="m-card m-rows">
          <label class="m-field"><span>固定支撑点</span><span class="m-selbox" id="mPinBox"><span id="mPinTxt">不固定</span>${ICO('chevron-down')}<select id="mPin"></select></span></label>
          <div class="m-switch-row">
            <span>固定多个支撑点</span>
            <label class="m-switch-ctrl"><input type="checkbox" id="mSupportToggle" aria-label="固定多个支撑点" aria-controls="mSupportChoices"><i></i></label>
          </div>
          <div id="mSupportChoices" class="support-choices" role="group" aria-label="固定的支撑点" hidden>
            <label><input type="checkbox" value="leftHand">左手掌</label>
            <label><input type="checkbox" value="rightHand">右手掌</label>
            <label><input type="checkbox" value="leftToe">左前脚掌</label>
            <label><input type="checkbox" value="rightToe">右前脚掌</label>
            <p class="support-status" id="mSupportStatus" role="status"></p>
          </div>
          <div class="m-switch-row">
            <div class="m-sw-lbl"><span>生理限位</span><button type="button" id="mRomProf" class="m-rom-pill" aria-label="切换限位档位">防反折</button></div>
            <label class="m-switch-ctrl" aria-label="开关生理限位"><input type="checkbox" id="mLimit"><i></i></label>
          </div>
          <div class="m-art-row">
            <span>美学画风</span>
            <div class="m-art-seg m-art-grid" id="mArtSeg">
              ${artCatalog.map(a => `<button type="button" data-art="${a.id}" title="${a.name}">${a.short}</button>`).join('')}
            </div>
          </div>
          <div class="m-art-row">
            <span>编辑场景</span>
            <div class="m-art-seg m-sc-seg" id="mSceneSeg">
              <button type="button" data-sc="none" class="on">极简</button>
              <button type="button" data-sc="dancehall">练舞室</button>
              <button type="button" data-sc="rooftop">天台</button>
              <button type="button" data-sc="court">球场</button>
              <button type="button" data-sc="stage">舞台</button>
              <button type="button" data-sc="battle-stage">决战台</button>
              <button type="button" data-sc="graffiti-cypher">涂鸦墙</button>
              <button type="button" data-sc="neon-block">霓虹台</button>
              <button type="button" data-sc="felt-stage">毛毡台</button>
              <button type="button" data-sc="suede-dohyo">麂皮台</button>
              <button type="button" data-sc="zaun">祖安</button>
            </div>
          </div>
          <div class="m-face-tool" id="mFaceToolRow" hidden>
            <div class="m-face-h"><span>漫画表情</span><small id="mFaceToolCur">经典</small></div>
            <div id="mFacePresetGrid" class="m-face-grid"></div>
            <div class="m-face-mini-sels">
              <label class="m-selbox"><span id="mFaceEyeTxt">豆豆眼</span>${ICO('chevron-down')}<select id="mFaceEye" aria-label="眼型"></select></label>
              <label class="m-selbox"><span id="mFaceMouthTxt">无嘴</span>${ICO('chevron-down')}<select id="mFaceMouth" aria-label="嘴型"></select></label>
              <label class="m-selbox"><span id="mFaceBrowTxt">平眉</span>${ICO('chevron-down')}<select id="mFaceBrow" aria-label="眉型"></select></label>
            </div>
          </div>
        </div>
        <div class="m-share-row">
          <button id="mCopyCode">${ICO('copy')}<span>复制分享码</span></button>
          <button id="mPasteCode">${ICO('paste')}<span>粘贴分享码</span></button>
        </div>
        <button type="button" id="mImportSmplx">${ICO('import')}<span>导入 SMPL-X 动作 / 定格</span></button>
      </div>
      ${showStyleTab ? `<div id="mPaneWardrobe" class="m-pane" role="tabpanel" aria-labelledby="mWardrobeTab" hidden>
        ${wardrobe ? '<div id="mWardrobePanel" class="wardrobe-panel" hidden></div>' : ''}
        <div id="mHairCard" class="m-card m-hair-card" hidden>
          <div class="m-hair-h"><b>发型与配色</b><small id="mHairCur">刺猬头</small></div>
          <div id="mHairStyles" class="m-hair-styles"></div>
          <div id="mHairColWrap" class="m-hair-row"><span class="m-hair-lbl">发色</span><div id="mHairCols" class="m-hair-swatches"></div></div>
          <div id="mHairCapWrap" class="m-hair-row" hidden><span class="m-hair-lbl">帽色</span><div id="mHairCaps" class="m-hair-swatches"></div></div>
        </div>
      </div>` : ''}
    </div>
  </section>`));
  // 全屏副页：菜单、分享码
  document.body.append(el(`<div id="mMenu" class="m-ui m-sheet" hidden>
    <div class="m-sheet-h"><b>Pose Studio</b>${isNextStudio ? '<a id="mClassic" href="/?studio=classic">回到旧版工作台</a>' : ''}<button class="mb m-close" aria-label="关闭">${ICO('x')}</button></div>
    <div class="m-sheet-b">
      <div class="m-list">
        <button data-mm2="lib">${ICO('folder')}<span><b>姿势库</b><small>打开、搜索、管理存过的姿势</small></span></button>
        <button data-mm2="anno">${ICO('note')}<span><b>标注</b><small>标签、箭头、关节备注（查看）</small></span></button>
        <button data-mm2="asset">${ICO('tag')}<span><b>名称 · 标签 · 备注</b><small>当前姿势的信息与历史版本</small></span></button>
        <button data-mm2="share">${ICO('qr')}<span><b>分享码</b><small>复制 / 粘贴，手机电脑互传</small></span></button>
      </div>
      <div class="m-lh" id="mBodyTitle" hidden>人体模型</div><div class="m-list" id="mBodyList"></div>
      <div class="m-lh">基础人体姿态</div><div class="m-list" id="mNewBaseList"></div>
      <div class="m-lh">Breaking 定格${window.__STUDIO_ONLINE__?.staticOnly ? '' : '与动画'}</div><div class="m-list" id="mNewBboyList"></div>
      <div class="m-lh">拍照与导出</div>
      <div class="m-list">
        <button data-mm2="photo">${ICO('camera')}<span><b>实景棚拍出图</b><small>4 大舞者 3D 实景、物理投影、画风与海报脚签</small></span></button>
        <button data-mm2="png">${ICO('image')}<span><b>透明背景 PNG</b><small>当前视角，1600×1600</small></span></button>
        <button data-mm2="pngbg">${ICO('image')}<span><b>带背景 PNG</b><small>暖白底色</small></span></button>
        <button data-mm2="hark">${ICO('send')}<span><b>发给 Hark</b><small>复制名称、备注和资产码</small></span></button>
      </div>
      <div class="m-lh">界面</div>
      <div class="m-list">
        <button data-mm2="theme">${ICO('moon')}<span><b>深色 / 浅色</b></span></button>
        <button data-mm2="help">${ICO('help')}<span><b>手势说明</b></span></button>
        <button data-mm2="desktop">${ICO('panel-left')}<span><b>切到电脑版界面</b><small>平板接了鼠标时用；可在帮助里切回</small></span></button>
      </div>
      <p class="m-foot">参考照片编辑、六视角导出、关节备注编辑请在电脑上做；手机上只查看。</p>
    </div></div>`));
  document.body.append(el(`<div id="mShare" class="m-ui m-sheet" hidden>
    <div class="m-sheet-h"><b>分享码</b><button class="mb m-close" aria-label="关闭">${ICO('x')}</button></div>
    <div class="m-sheet-b">
      <p class="m-p">电脑和手机之间用分享码互传：一边复制，另一边粘贴就是同一个姿势（含标注）。</p>
      <button id="mShCopy" class="m-big">${ICO('copy')}<span>复制当前姿势的分享码</span></button>
      <textarea id="mShOut" readonly rows="4" aria-label="当前分享码"></textarea>
      <p class="m-small">复制不了时：点一下上面的框，长按「全选 → 拷贝」。</p>
      <div class="m-divider"></div>
      <button id="mShPaste" class="m-big soft">${ICO('paste')}<span>从剪贴板粘贴并载入</span></button>
      <textarea id="mShIn" rows="4" placeholder="或者把分享码 / 资产码 / 链接粘贴到这里（PS1.… / PSA1.…）" aria-label="粘贴分享码"></textarea>
      <button id="mShLoad" class="m-big ghost">${ICO('import')}<span>载入框里的分享码</span></button>
    </div></div>`));
  if (isNextStudio) {
    // One shared looks panel follows the breakpoint. Retire the old local
    // controls before wire() so they never bind to the same actions twice.
    $('mPaneWardrobe').replaceChildren(el(`<div id="mStudioSections" role="group" aria-label="造型分类">
      ${[['wear','穿搭'],['body','体型'],['hair','发型'],['face','表情'],['art','画风'],['scene','场景']].map(([id, title]) =>
        `<button type="button" data-studio-section="${id}" aria-pressed="${id === 'wear'}" aria-controls="mStudioMount">${title}</button>`).join('')}
    </div>`), el('<div id="mStudioMount"></div>'));
    document.querySelectorAll('#mPaneTool .m-art-row, #mFaceToolRow, #mFaceCard').forEach(row => row.remove());
    $('mTabs').prepend($('mWardrobeTab'));
    $('mTabs').querySelector('[data-mtab="skel"] span').textContent = '摆姿';
    $('mTabs').after($('mCollapse'));
  }
  // 姿势库、右侧面板当全屏副页时的标题栏
  $('lib').prepend(el(`<div class="m-sheet-h m-ui"><b>姿势库</b><button class="mb m-close" data-close="lib" aria-label="关闭">${ICO('x')}</button></div>`));
  $('panel').prepend(el(`<div class="m-sheet-h m-ui"><b id="mPanelTitle">标注</b><button class="mb m-close" data-close="panel" aria-label="关闭">${ICO('x')}</button></div>`));
  // 额外图标
  const defs = document.querySelector('svg defs');
  defs.insertAdjacentHTML('beforeend', `<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></symbol><symbol id="i-skel" viewBox="0 0 24 24"><circle cx="12" cy="4.2" r="2.2"/><path d="M12 6.4v8.2M5 9.6l7-.8 7 .8M12 14.6l-3.6 6.2M12 14.6l3.6 6.2"/><circle cx="5" cy="9.6" r="1.25" fill="currentColor"/><circle cx="19" cy="9.6" r="1.25" fill="currentColor"/><circle cx="12" cy="14.6" r="1.25" fill="currentColor"/><circle cx="8.4" cy="20.8" r="1.25" fill="currentColor"/><circle cx="15.6" cy="20.8" r="1.25" fill="currentColor"/></symbol><symbol id="i-sliders" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2.2" fill="var(--surface)"/><circle cx="16" cy="12" r="2.2" fill="var(--surface)"/><circle cx="11" cy="17" r="2.2" fill="var(--surface)"/></symbol><symbol id="i-tools" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></symbol><symbol id="i-qr" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h7v-4"/></symbol>`);
}

/* ---------- 手机专属精致人体骨架图（340×200，专为底部抽屉一屏完整展示优化） ---------- */
const RIG_W = 340, RIG_H = 200;
const RIG_POS = {
  head: [170, 19], neck: [170, 38], torso: [170, 56], spineUpper: [170, 76], spineLower: [170, 96], pelvis: [170, 116],
  rightScapula: [142, 51], rightUpperArm: [114, 56], rightForearm: [74, 68], rightHand: [34, 80],
  leftScapula: [198, 51], leftUpperArm: [226, 56], leftForearm: [266, 68], leftHand: [306, 80],
  rightThigh: [148, 128], rightShin: [141, 158], rightFoot: [134, 187], rightToe: [118, 191],
  leftThigh: [192, 128], leftShin: [199, 158], leftFoot: [206, 187], leftToe: [222, 191],
};
const RIG_SEGS = [
  ['head', 'neck', 'head'], ['neck', 'torso', 'neck'], ['torso', 'spineUpper', 'torso'],
  ['spineUpper', 'spineLower', 'spineUpper'], ['spineLower', 'pelvis', 'spineLower'],
  ...['right', 'left'].flatMap(s => [
    ['torso', s + 'Scapula', s + 'Scapula'], [s + 'Scapula', s + 'UpperArm', s + 'Scapula'],
    [s + 'UpperArm', s + 'Forearm', s + 'UpperArm'], [s + 'Forearm', s + 'Hand', s + 'Forearm'],
    ['pelvis', s + 'Thigh', s + 'Thigh'], [s + 'Thigh', s + 'Shin', s + 'Thigh'], [s + 'Shin', s + 'Foot', s + 'Shin'],
    [s + 'Foot', s + 'Toe', s + 'Toe'],
  ]),
];
// 平滑对称人体剪影轮廓（与 RIG_POS 解剖对齐）
const RIG_SIL = 'M163 34 C156 39 149 41 140 42 C127 43 116 44 109 47 L71 59 L32 71 C24 74 17 77 17 81 C17 85 24 88 35 87 L76 77 L115 67 C124 65 131 66 135 69 C137 78 139 89 141 101 C138 111 132 119 132 129 L128 158 L124 184 C121 186 113 188 114 192 C115 196 126 196 136 195 C142 194 145 191 146 185 L153 158 L161 134 C164 130 167 129 170 129 C173 129 176 130 179 134 L187 158 L194 185 C195 191 198 194 204 195 C214 196 225 196 226 192 C227 188 219 186 216 184 L212 158 L208 129 C208 119 202 111 199 101 C201 89 203 78 205 69 C209 66 216 65 225 67 L264 77 L305 87 C316 88 323 85 323 81 C323 77 316 74 308 71 L269 59 L231 47 C224 44 213 43 200 42 C191 41 184 39 177 34 Z';
function buildRigMap() {
  const bm = document.createElement('div'); bm.className = 'bm m-rig';
  const lines = RIG_SEGS.map(([a, b, seg]) => {
    if (!M.J[a] || !M.J[b]) return '';
    const p = RIG_POS[a], q = RIG_POS[b];
    const spine = a === 'head' || a === 'neck' || a === 'torso' || a === 'spineUpper' || a === 'spineLower';
    return `<line class="bone${spine ? ' spine' : ''}" data-seg="${seg}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"/>`;
  }).join('');
  bm.innerHTML = `<svg class="bones" viewBox="0 0 ${RIG_W} ${RIG_H}" aria-hidden="true">
    <line class="axis" x1="170" y1="6" x2="170" y2="194"/>
    <ellipse class="sil" cx="170" cy="19" rx="11.5" ry="13.5"/>
    <path class="sil" d="${RIG_SIL}"/>
    <g class="bone-grp">${lines}</g>
  </svg>`;
  for (const j of M.JOINTS) {
    const [x, y] = RIG_POS[j.id];
    const b = document.createElement('button');
    b.className = 'jp' + (/Scapula|neck|Toe/.test(j.id) ? ' sm' : '');
    b.dataset.id = j.id; b.tabIndex = -1; b.setAttribute('aria-label', j.name);
    b.style.left = (x / RIG_W * 100) + '%'; b.style.top = (y / RIG_H * 100) + '%';
    bm.appendChild(b);
  }
  return bm;
}

/* ---------- 同步：顶栏、抽屉 ---------- */
function mirrorAttr(src, dst, attr) { const f = () => { if (attr === 'disabled') dst.disabled = src.disabled; else if (attr === 'hidden') dst.hidden = src.hidden; else dst.textContent = src.textContent; }; new MutationObserver(f).observe(src, { attributes: true, childList: true, characterData: true, subtree: true }); f(); }
let builtFor = null, slDrag = false;
function deskRows() { return [...$('sliders').querySelectorAll('.sl')]; }
// v4r6：每轴一行紧凑布局（色标 + 名称 + 数值输入），滑条紧随；去掉 ±1/±5 按钮。
// 滑条按「相对拖动」：按下不跳值，手指横移多少就转多少；拖动时手指往上（或往下）离开滑条越远越细
//（< 48 px ×1、48–120 px ×1/4、≥ 120 px ×1/10），当前值放大显示在手指上方。数值框可直接输入。
const SCRUB = [[48, 1, ''], [120, 0.25, '细 ×1/4'], [1e9, 0.1, '超细 ×1/10']];
let slD = null;
function axLims(i) { const r = deskRows()[i]?.querySelector('input[type=range]'); return r ? [+r.min, +r.max] : [-180, 180]; }
function axVal(i) { return M.selected ? M.jointEuler(M.selected)[i] : 0; }
function fmt(v) { return (Math.abs(v) < 0.05 ? 0 : v).toFixed(1); }
function buildSl() {
  const box = $('mSl'); box.innerHTML = ''; builtFor = M.selected;
  deskRows().forEach((d, i) => {
    const lab = d.querySelector('label'), ax = 'XYZ'[i], name = lab.title || lab.textContent.slice(1);
    const row = el(`<div class="m-sl ax-${ax.toLowerCase()}">
      <div class="m-sl-t"><b>${ax}</b><span>${name}</span><label class="m-val"><input type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="${ax} ${name}（度，可直接输入）"><i>°</i></label></div>
      <div class="m-trk"><input type="range" tabindex="-1" aria-label="${ax} 轴"></div></div>`);
    const rng = row.querySelector('input[type=range]'), val = row.querySelector('.m-val input'), trk = row.querySelector('.m-trk');
    // 数值框：点开直接输入，回车/离开即生效（超出范围按限位夹紧）
    val.addEventListener('focus', () => setTimeout(() => { if (document.activeElement === val) val.select(); }, 0));   // select() 会重新抢焦点：只在仍有焦点时选中
    val.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); val.blur(); } else if (e.key === 'Escape') { val.value = fmt(axVal(i)); val.blur(); } });
    val.addEventListener('change', () => {
      const v = parseFloat(String(val.value).replace(/[−–—]/g, '-').replace(/[^\d.+-]/g, ''));
      if (!Number.isFinite(v) || !M.selected) { val.value = fmt(axVal(i)); return; }
      M.axisSet(i, v); M.axisEnd(i); syncNow(); val.value = fmt(axVal(i));   // 夹紧后的实际值写回（焦点还在框里时 syncSl 不改它）
    });
    // 滑条：相对拖动 + 远离变细
    trk.addEventListener('pointerdown', e => {
      if (e.button > 0 || !M.selected) return;
      try { trk.setPointerCapture(e.pointerId); } catch (_) { }
      const r = trk.getBoundingClientRect();
      slD = { i, id: e.pointerId, row, rng, trk, lx: e.clientX, x0: e.clientX, y0: e.clientY, cy: r.top + r.height / 2, top: r.top, w: r.width, v: axVal(i), mode: 'pend', moved: false, rate: 1 };
      slDrag = true; row.classList.add('drag'); bubble(e.clientX, e.clientY);
    });
    const mv = e => {
      if (!slD || slD.id !== e.pointerId) return;
      // 先判方向：先竖着动 = 滚动抽屉（滑条区 touch-action:none，自己滚）；先横着动 = 拖滑条，之后再上下移只改变精细度
      if (slD.mode === 'pend') {
        const ax = Math.abs(e.clientX - slD.x0), ay = Math.abs(e.clientY - slD.y0);
        if (Math.hypot(ax, ay) < 6) return;
        if (ay > ax * 1.5) { slD.mode = 'scroll'; slD.st0 = $('mBody').scrollTop; $('mBubble').hidden = true; row.classList.remove('drag'); }
        else { slD.mode = 'drag'; slD.lx = slD.x0; }
      }
      if (slD.mode === 'scroll') { $('mBody').scrollTop = slD.st0 - (e.clientY - slD.y0); return; }
      const dx = e.clientX - slD.lx, dy = Math.abs(e.clientY - slD.cy); slD.lx = e.clientX;
      slD.rate = SCRUB.find(z => dy < z[0])[1];
      if (!dx) { bubble(e.clientX, e.clientY); return; }
      slD.moved = true;
      const [lo, hi] = axLims(i), k = (hi - lo) / Math.max(80, slD.w - 28);
      slD.v = Math.min(hi, Math.max(lo, slD.v + dx * k * slD.rate));
      M.axisSet(i, slD.v); rng.value = String(axVal(i)); syncNow(); bubble(e.clientX, e.clientY);
    };
    const up = e => {
      if (!slD || slD.id !== e.pointerId) return;
      if (slD.moved) M.axisEnd(i);
      row.classList.remove('drag'); slD = null; slDrag = false; $('mBubble').hidden = true; sync();
    };
    trk.addEventListener('pointermove', mv); trk.addEventListener('pointerup', up); trk.addEventListener('pointercancel', up); trk.addEventListener('lostpointercapture', up);
    box.appendChild(row);
  });
}
function bubble(x, y) {
  if (!slD) return; const b = $('mBubble'), i = slD.i, z = SCRUB.find(z => z[1] === slD.rate);
  b.querySelector('b').textContent = 'XYZ'[i]; b.className = 'm-ui ax-' + 'xyz'[i] + (slD.rate < 1 ? ' fine' : '');
  b.querySelector('span').textContent = slD.row.querySelector('.m-sl-t span').textContent;
  b.querySelector('output').textContent = fmt(axVal(i)) + '°';
  b.querySelector('small').textContent = z[2] || '↑ 手指上移更细';
  b.hidden = false;
  const bw = b.offsetWidth || 180, left = Math.min(innerWidth - bw / 2 - 6, Math.max(bw / 2 + 6, x));
  b.style.left = left + 'px'; b.style.top = Math.max(8, Math.min(y, slD.top) - 22) + 'px';
}
function syncSl() {
  if (M.selected !== builtFor || $('mSl').children.length !== deskRows().length) buildSl();
  const ms = [...$('mSl').children], sn = M.snapDeg;
  deskRows().forEach((d, i) => {
    const m = ms[i]; if (!m) return; const rng = m.querySelector('input[type=range]'), val = m.querySelector('.m-val input'), [lo, hi] = axLims(i), v = axVal(i);
    rng.min = lo; rng.max = hi; rng.step = sn || 0.1; rng.value = String(v);
    if (document.activeElement !== val) val.value = fmt(v);
  });
}
function studioEdit(edit) {
  MOB.clean = !edit;
  dispatchEvent(new CustomEvent('studio-edit', { detail: edit }));
  sync();
}
function setTab(tab) {
  const panes = new Map([
    ['skel', $('mPaneSkel')], ['tune', $('mPaneTune')],
    ['tool', $('mPaneTool')], ['wardrobe', $('mPaneWardrobe')],
  ]);
  if (!panes.get(tab)) return;
  if (tab !== 'tune') M.handShapes.panel?.close();
  MOB.tab = tab;
  if (isNextStudio && MOB.on) {
    $('mDrawer').dataset.pane = tab;
    if (tab === 'wardrobe') {
      MOB.sel = null;
      M.unmark();
      if (M.tool === 'ik') M.setTool('rotate');
      studioEdit(false);
    } else if (tab === 'skel' || tab === 'tune') studioEdit(true);
  }
  $('mTabs').querySelectorAll('[data-mtab]').forEach(b => {
    const on = b.dataset.mtab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  for (const [k, pane] of panes) {
    if (!pane) continue;
    const on = k === tab;
    pane.hidden = !on;
    pane.classList.toggle('on', on);
  }
  $('mBody').classList.toggle('no-scroll', tab === 'skel');
  $('mBody').scrollTop = 0;
}
function syncMap() {
  const box = $('mMap'); if (!box) return;
  for (const b of box.querySelectorAll('.jp')) {
    const o = M.J[b.dataset.id]?.btn; if (!o) continue;
    b.className = o.className; b.classList.toggle('sel', b.dataset.id === MOB.sel);
  }
  for (const ln of box.querySelectorAll('line.bone')) ln.classList.toggle('sel', !!MOB.sel && ln.dataset.seg === MOB.sel);
  const go = $('mGoTune'), tip = $('mRigTip');
  if (go) { go.hidden = !MOB.sel; if (MOB.sel) $('mGoTuneTxt').textContent = M.J[MOB.sel].name + ' · 微调'; }
  if (tip) tip.hidden = !!MOB.sel;
}
let syncQ = 0;
function sync() { if (syncQ) return; syncQ = requestAnimationFrame(() => { syncQ = 0; syncNow(); }); }
function syncNow() {
  if (!MOB.on || !M) return;
  const sel = MOB.sel, ik = M.tool === 'ik';
  app.classList.toggle('m-has-sel', !!sel);
  $('mSelDot').classList.toggle('on', !!sel);
  $('mSelName').textContent = sel ? M.J[sel].name : (ik ? '拖手脚' : '未选中部位');
  const hint = $('mSelHint');
  if (ik) hint.textContent = '拖手/脚移动，或上下拖胸背点顶背/沉胸';
  else if (!sel) hint.textContent = '点骨架或画面身体选部位';
  else if (M.invOn) hint.textContent = `拖画面 = 转${M.sideNames(sel)[1]}（黄色部分）`;
  else hint.textContent = hingeSel() ? '单指上下拖画面弯曲' : '单指拖画面转它 · 双指拧自转';
  { const mc = $('mChestCard'); if (mc) mc.hidden = !(sel === 'torso' || sel === 'spineUpper'); }
  if (M.scapula03) {
    const card = $('mScapCard');
    card.hidden = !['torso', 'spineUpper', 'leftScapula', 'rightScapula'].includes(sel);
    if (!card.hidden) {
      const v = Math.round(M.scapulaValue() * 100);
      const text = v ? `${v < 0 ? '夹背' : '展肩'} ${Math.abs(v)}%` : '中立';
      $('mScapRng').value = v;
      $('mScapRng').setAttribute('aria-valuetext', text);
      $('mScapValue').textContent = text;
      $('mScapDown').disabled = v <= -100;
      $('mScapUp').disabled = v >= 100;
      $('mScapReset').disabled = v === 0;
    }
  }
  const handSide = M.handShapes.sideForJoint(sel), handCard = $('mHandCard');
  handCard.hidden = !M.handShapes.available || !handSide;
  M.handShapes.panel?.sync(handSide);
  if (!handCard.hidden) {
    const preset = M.handShapes.pose[handSide];
    $('mHandShape').value = preset;
    $('mHandShapeTxt').textContent = preset === 'custom' ? '自定义' : M.handShapes.presets[preset];
  }
  const gc = M.groundContact, contactCard = $('mContactCard');
  if (contactCard) {
    const isCt = !!gc?.isContactJoint(sel);
    contactCard.hidden = !isCt;
    if (isCt) {
      const rep = gc.lastReports[sel] || gc.inspectLimb(sel, { sync: false });
      const st = gc.formatStatus(rep);
      const en = document.documentElement.lang === 'en';
      $('mContactDot').dataset.tone = st.tone;
      $('mContactStat').textContent = st.text;
      $('mContactPlant').textContent = rep?.verb || (en ? 'Plant flat' : '压平贴地');
      const focused = gc.focusActive === sel;
      $('mContactFocus').classList.toggle('on', focused);
      $('mContactFocus').textContent = focused ? (en ? 'Exit' : '退出特写') : (en ? 'Close-up' : '贴地特写');
      const pinned = gc.isPinnedFor(sel);
      $('mContactPin').classList.toggle('on', pinned);
      $('mContactPin').textContent = pinned ? (en ? 'Pinned' : '已固定') : (en ? 'Pin' : '固定撑地');
    }
  }
  const faceApi = M.face, hasFace = !!faceApi?.available;
  const fc = $('mFaceCard'), ft = $('mFaceToolRow');
  if (fc) fc.hidden = !hasFace || sel !== 'head';
  if (ft) ft.hidden = !hasFace;
  if (hasFace && !isNextStudio) {
    const fe = faceApi.expr, pid = faceApi.matchPreset();
    const eN = faceApi.eyes.find(x => x.id === fe.eye)?.name || fe.eye;
    const mN = faceApi.mouths.find(x => x.id === fe.mouth)?.name || fe.mouth;
    const bN = faceApi.brows.find(x => x.id === fe.brow)?.name || fe.brow;
    const pN = faceApi.presets.find(x => x.id === pid)?.name || '自定义';
    if ($('mFaceToolCur')) $('mFaceToolCur').textContent = pN;
    document.querySelectorAll('#mFacePresetGrid [data-fp], #mFaceTunePresets [data-fp]').forEach(b => b.classList.toggle('on', b.dataset.fp === pid));
    for (const [selEl, txtEl, val, label] of [
      [$('mFaceEye'), $('mFaceEyeTxt'), fe.eye, eN],
      [$('mFaceMouth'), $('mFaceMouthTxt'), fe.mouth, mN],
      [$('mFaceBrow'), $('mFaceBrowTxt'), fe.brow, bN],
      [$('mFaceTuneEye'), $('mFaceTuneEyeTxt'), fe.eye, eN],
      [$('mFaceTuneMouth'), $('mFaceTuneMouthTxt'), fe.mouth, mN],
      [$('mFaceTuneBrow'), $('mFaceTuneBrowTxt'), fe.brow, bN],
    ]) {
      if (selEl) selEl.value = val;
      if (txtEl) txtEl.textContent = label;
    }
  }
  const side = $('mSide'); side.hidden = !sel || ik;
  if (sel) { const [a, b] = M.sideNames(sel); side.children[0].textContent = '转' + a; side.children[1].textContent = '转' + b; side.children[0].classList.toggle('on', !M.invOn); side.children[1].classList.toggle('on', M.invOn); side.classList.toggle('inv', M.invOn); }
  $('mTuneBadge').hidden = !sel || MOB.tab === 'tune';
  $('mTuneEmpty').hidden = !!sel; $('mTuneMain').hidden = !sel;
  if (sel) { syncSl(); $('mOther').disabled = $('copySide').hidden; }
  const pin = $('mPin'); pin.value = $('pinSel').value;
  $('mPinTxt').textContent = pin.options[pin.selectedIndex]?.text || '不固定';
  $('mPinBox').classList.toggle('on', !!pin.value);
  $('mLimit').checked = $('limitToggle').checked;
  { const rb = $('mRomProf'), rm = window.__poseStudio?.rom; if (rb && rm) rb.textContent = rm.ROMJ.PROFILES[rm.prof] || '防反折'; }
  { const as = window.__poseStudio?.art?.style || 'cel'; document.querySelectorAll('#mArtSeg button').forEach(b => b.classList.toggle('on', b.dataset.art === as)); }
  { const sc = window.__poseStudio?.scene?.id || 'none'; document.querySelectorAll('#mSceneSeg button').forEach(b => b.classList.toggle('on', b.dataset.sc === sc)); }
  if (M.cameraRig) {
    if ($('mFloorCamBtn')) $('mFloorCamBtn').classList.toggle('on', M.cameraRig.floorActive);
    if ($('mFloorPlaceBtn')) $('mFloorPlaceBtn').classList.toggle('on', M.cameraRig.placing);
    if ($('mBulletBtn')) $('mBulletBtn').classList.toggle('on', M.cameraRig.bulletTime?.active);
    document.querySelectorAll('#mLensSeg button').forEach(b => b.classList.toggle('on', b.dataset.mlens === M.cameraRig.lensId));
    document.querySelectorAll('#mRollSeg button').forEach(b => b.classList.toggle('on', +b.dataset.mroll === M.cameraRig.rollDeg));
  }
  {
    const hApi = M.hair, hc = $('mHairCard');
    if (hc) {
      hc.hidden = !hApi?.available;
      if (hApi?.available) {
        const hs = hApi.state, sMeta = hApi.styles.find(x => x.id === hs.style);
        if ($('mHairCur')) $('mHairCur').textContent = sMeta?.name || hs.style;
        const more = hc.querySelector('.hair-more');
        if (more && sMeta && !sMeta.featured && more.dataset.last !== hs.style) more.open = true;
        if (more) more.dataset.last = hs.style;
        hc.querySelectorAll('[data-mhs]').forEach(b => b.classList.toggle('on', b.dataset.mhs === hs.style));
        hc.querySelectorAll('[data-mhc]').forEach(b => b.classList.toggle('on', b.dataset.mhc === hs.color));
        hc.querySelectorAll('[data-mcap]').forEach(b => b.classList.toggle('on', b.dataset.mcap === hs.cap));
        if ($('mHairColWrap')) $('mHairColWrap').classList.toggle('dim', hs.style === 'none');
        const hasCap = hApi.hasCapColor ? hApi.hasCapColor(hs.style) : ['beanie', 'cap', 'bun', 'ekko'].includes(hs.style);
        if ($('mHairCapWrap')) {
          $('mHairCapWrap').hidden = !hasCap;
          const lbl = $('mHairCapWrap').querySelector('.m-hair-lbl');
          if (lbl) lbl.textContent = hs.style === 'bun' ? '发圈' : hs.style === 'ekko' ? '发环' : '帽色';
        }
      }
    }
  }
  if ($('mCleanBtn')) $('mCleanBtn').classList.toggle('on', MOB.clean);
  if (isNextStudio) $('mCleanBtn').setAttribute('aria-pressed', String(MOB.clean));
  $('stage').classList.toggle('m-clean-preview', MOB.clean);
  document.querySelectorAll('#mMode [data-mm]').forEach(b => b.classList.toggle('on', b.dataset.mm === (ik ? 'ik' : 'rotate')));
  $('mFine').hidden = (!sel && !ik) || MOB.clean; $('mFine').classList.toggle('on', MOB.fine || MOB.fineLatch); $('mFine').classList.toggle('latch', MOB.fineLatch);
  syncMap();
}

/* ---------- 选中 ---------- */
const selMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: .34, depthTest: false }));
selMesh.renderOrder = 998; selMesh.visible = false;
function selectM(id, { buzz = true, toTune = true } = {}) {
  if (id !== MOB.sel) $('mBody').scrollTop = 0;
  MOB.sel = id; M.select(id);
  if (toTune && MOB.tab !== 'tune') setTab('tune');
  if (buzz) try { navigator.vibrate?.(12); } catch (e) { }
  sync();
}
function deselect() {
  M.handShapes.panel?.sync(null);
  MOB.sel = null; M.unmark(); selMesh.visible = false;
  if (MOB.tab === 'tune') setTab('skel');
  sync();
}

/* ---------- 投影工具 ---------- */
function rect() { return M.cvs.getBoundingClientRect(); }
function toPx(v) { const r = rect(), p = v.clone().project(M.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height, p.z]; }
function camAxes() { const m = M.camera.matrixWorld.elements; return { right: new V3(m[0], m[1], m[2]).normalize(), up: new V3(m[4], m[5], m[6]).normalize(), back: new V3(m[8], m[9], m[10]).normalize() }; }
function pxPerM(at) { const a = toPx(at), b = toPx(at.clone().add(camAxes().right.multiplyScalar(0.1))); return Math.hypot(b[0] - a[0], b[1] - a[1]) * 10; }
function distSeg2(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }

// 点选：先精确拾取（GPU），点不中再用加粗的胶囊（每段身体的命中半径 + 16 px）
function pickAt(x, y) {
  const g = M.gpuPick(x, y); if (g) return g;
  M.bones.pelvis.updateWorldMatrix(true, true);
  const cand = []; const cp = M.camera.getWorldPosition(new V3());
  for (const j of M.JOINTS) {
    const [a, b] = M.segOf(j.id), pa = toPx(a), pb = toPx(b), mid = a.clone().lerp(b, .5);
    const rpx = RAD[j.id] * pxPerM(mid) + 16, d = distSeg2([x, y], pa, pb);
    if (d < rpx) cand.push({ id: j.id, s: d / rpx, z: cp.distanceTo(mid) });
  }
  if (!cand.length) return null;
  const z0 = Math.min(...cand.map(c => c.z)); let best = null, bs = 1e9;
  for (const c of cand) { const s = c.s + (c.z - z0) * 0.8; if (s < bs) { bs = s; best = c.id; } }
  return best;
}

/* ---------- 转关节（屏幕空间，相对关节） ----------
 * 单指：垂直于肢体（画面上）的分量 = 在画面平面里摆（末端跟着手指走）；顺着肢体的分量 = 往屏幕里压（往外推）/ 朝你抬（往回拉）。
 * 双指拧：绕肢体自身的轴转。限位、固定支撑点、转上身/转下身都走原来的解算。 */
let rot = null;
function hingeSel() {
  const joint = M.J[MOB.sel];
  return joint?.hinge || joint?.ax?.length === 1;
}
function rotSeg() {
  const id = MOB.sel; M.bones.pelvis.updateWorldMatrix(true, true);
  if (M.invOn) {
    const piv = M.wp(M.invKey(id)), ms = [...M.movingSet(id)], c = new V3(); for (const k of ms) c.add(M.segOf(k)[1]); c.multiplyScalar(1 / ms.length);
    return [piv, c.distanceTo(piv) < 0.03 ? piv.clone().add(new V3(0, -0.3, 0)) : c];
  }
  return M.segOf(id);
}
function rotBegin() {
  M.pause(); M.beginEdit();
  rot = { inv: M.invOn, D: new THREE.Quaternion() };
  if (rot.inv) M.invDragBegin();
  M.tintFlash();
}
function rotApply(dq) {
  const id = MOB.sel;
  if (rot.inv) { rot.D.premultiply(dq); M.invApply(rot.D); }
  else { M.setWorldQ(id, dq.multiply(M.wq(id))); M.applyLimit(id); M.pinFix(); }
  M.refreshUI(true); M.tintFlash();
}
function rotDrag(dx, dy) {
  const sens = (MOB.fine || MOB.fineLatch) ? FINE : 1;
  if (hingeSel()) {
    if (dy) {
      const axis = new V3(1, 0, 0).applyQuaternion(M.wq(MOB.sel));
      rotApply(new THREE.Quaternion().setFromAxisAngle(axis, dy * sens / 70));
    }
    return;
  }
  const [piv, tip] = rotSeg(), A = camAxes(), pp = toPx(piv), pt = toPx(tip);
  let sx = pt[0] - pp[0], sy = pt[1] - pp[1], L = Math.hypot(sx, sy);
  const Lfull = piv.distanceTo(tip) * pxPerM(piv);
  if (L < 2) { sx = 0; sy = 1; L = 1; }
  const ux = sx / L, uy = sy / L, Leff = Math.max(L, 0.35 * Lfull, 70);
  const th = (dx * uy - dy * ux) / Leff * sens, ph = (dx * ux + dy * uy) / Leff * sens;
  const sIn = A.right.clone().multiplyScalar(ux).addScaledVector(A.up, -uy).normalize();
  const a2 = new V3().crossVectors(A.back, sIn).normalize();
  const dq = new THREE.Quaternion().setFromAxisAngle(A.back, th).multiply(new THREE.Quaternion().setFromAxisAngle(a2, ph));
  rotApply(dq);
}
function rotTwist(da) {
  const sens = (MOB.fine || MOB.fineLatch) ? FINE : 1;
  const [piv, tip] = rotSeg(); let ax = tip.clone().sub(piv); if (ax.lengthSq() < 1e-8) ax = camAxes().back; ax.normalize();
  // 画面 y 向下：手指顺时针拧（da>0）= 朝向观看者的轴看是顺时针 → 绕「朝你」的轴负方向
  const towards = ax.dot(camAxes().back) >= 0 ? 1 : -1;
  rotApply(new THREE.Quaternion().setFromAxisAngle(ax, -da * sens * towards));
}
function rotEnd() { if (!rot) return; if (rot.inv) M.invEnd(); rot = null; M.endEdit(); sync(); }

/* ---------- 视角：单指转、双指缩放/平移 ---------- */
function orbitBy(dx, dy) {
  const cam = M.camera, t = M.orbit.target, off = cam.position.clone().sub(t), sp = new THREE.Spherical().setFromVector3(off);
  sp.theta -= dx * ORBIT_K; sp.phi = Math.max(0.05, Math.min(Math.PI - 0.05, sp.phi - dy * ORBIT_K));
  off.setFromSpherical(sp); cam.position.copy(t).add(off); cam.lookAt(t); M.orbit.update();
  clearViewOn();
}
function zoomBy(s) {   // s>1 放大
  const cam = M.camera, t = M.orbit.target;
  if (cam.isOrthographicCamera) { cam.zoom = Math.max(0.2, Math.min(8, cam.zoom * s)); cam.updateProjectionMatrix(); }
  else { const off = cam.position.clone().sub(t), d = Math.max(0.4, Math.min(12, off.length() / s)); cam.position.copy(t).add(off.setLength(d)); }
  M.orbit.update(); clearViewOn();
}
function panBy(dx, dy) {
  const cam = M.camera, t = M.orbit.target, A = camAxes(), h = rect().height;
  const wpp = cam.isOrthographicCamera ? (cam.top - cam.bottom) / cam.zoom / h : 2 * cam.position.distanceTo(t) * Math.tan(cam.fov * Math.PI / 360) / h;
  const mv = A.right.multiplyScalar(-dx * wpp).addScaledVector(A.up, dy * wpp);
  t.add(mv); cam.position.add(mv); M.orbit.update(); clearViewOn();
}
function clearViewOn() { document.querySelectorAll('#mViews [data-mv]').forEach(b => b.classList.remove('on')); }

/* ---------- 拖手脚（拖点在手指上方 IK_OFF px，带放大镜） ---------- */
let ik = null;
function ikEnds() { M.bones.pelvis.updateWorldMatrix(true, true); return [...Object.keys(M.IKCH), 'torso'].map(e => ({ e, p: toPx(M.wp(e)) })); }
function ikHit(x, y) {
  const ends = ikEnds(); let best = null, bd = 1e9;
  for (const c of ends) { const d = Math.hypot(c.p[0] - x, c.p[1] - (y - IK_OFF)); if (d < 60 && d < bd) { bd = d; best = c; } }
  if (best) return best;
  for (const c of ends) { const d = Math.hypot(c.p[0] - x, c.p[1] - y); if (d < 52 && d < bd) { bd = d; best = c; } }
  return best;
}
function ikBegin(hit, x, y) {
  M.pause(); M.setIkEnd(hit.e); MOB.sel = hit.e; M.beginEdit(); M.ikBegin();
  ik = { e: hit.e, g0: [hit.p[0] - x, hit.p[1] - y], x0: x, y0: y, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camAxes().back, M.wp(hit.e)) };
  try { navigator.vibrate?.(10); } catch (e) { }
  ikMove(x, y);
}
function ikCursor(x, y) { const tr = Math.min(1, Math.hypot(x - ik.x0, y - ik.y0) / 48), gx = ik.g0[0] * (1 - tr), gy = ik.g0[1] + (-IK_OFF - ik.g0[1]) * tr; return [x + gx, y + gy]; }
const _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();
function ikMove(x, y) {
  const [cx, cy] = ikCursor(x, y); ik.cur = [cx, cy];
  const r = rect(); _ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); _ray.setFromCamera(_ndc, M.camera);
  const T = new V3(); if (!_ray.ray.intersectPlane(ik.plane, T)) return;
  M.ikTarget.position.copy(T); M.solveIK(ik.e, T); M.refreshUI(true);
  const sr = $('stage').getBoundingClientRect(), cur = $('mCursor'); cur.hidden = false; cur.style.transform = `translate(${cx - sr.left}px,${cy - sr.top}px)`;
  const lp = $('mLoupe'); lp.hidden = false; lp.classList.toggle('right', cx - sr.left < 170 && cy - sr.top < 230);
}
function ikEnd() { if (!ik) return; ik = null; $('mCursor').hidden = true; $('mLoupe').hidden = true; M.chestEnd?.(); M.endEdit(); sync(); }
function drawLoupe() {
  if (!ik?.cur) return; const c = $('mLoupe').querySelector('canvas'), g = c.getContext('2d'), src = M.renderer.domElement, r = rect();
  const k = src.width / r.width, half = 34 * k, sx = (ik.cur[0] - r.left) * k - half, sy = (ik.cur[1] - r.top) * k - half;
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--vp-1') || '#faf6ef'; g.fillRect(0, 0, c.width, c.height);
  try { g.drawImage(src, sx, sy, half * 2, half * 2, 0, 0, c.width, c.height); } catch (e) { }
}

/* ---------- 触摸手势 ---------- */
const ptrs = new Map(); let G = null;
const two = () => { const [a, b] = [...ptrs.values()]; return { a: Math.atan2(b.y - a.y, b.x - a.x), d: Math.hypot(b.x - a.x, b.y - a.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; };
function gestureLabel(t) { const g = $('mGest'); if (!t) { g.hidden = true; return; } g.textContent = t; g.hidden = false; }
function passThrough() { return M.tool === 'note' || M.tool === 'arrow' || !!M.cameraRig?.placing; }
function onDown(e) {
  if (!MOB.on || e.target !== M.cvs || !MOB.ready || passThrough()) return;
  e.stopPropagation(); e.preventDefault(); try { M.cvs.setPointerCapture(e.pointerId); } catch (_) { }
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY });
  if (ptrs.size === 1) {
    G = { k: 'pend', t0: e.timeStamp, x0: e.clientX, y0: e.clientY };
    if (M.tool === 'ik' && !M.handShapes.panel?.active && !(isNextStudio && MOB.clean)) { const h = ikHit(e.clientX, e.clientY); if (h) G.ikHit = h; }
  } else if (ptrs.size === 2) {
    if (G?.k === 'rot') rotEnd(); if (G?.k === 'ik') ikEnd();
    const t = two(); G = { k: 'two', a0: t.a, d0: t.d, c0: [t.cx, t.cy], last: t };
  } else G = { k: 'done' };
}
function onMove(e) {
  if (!ptrs.has(e.pointerId)) return; e.stopPropagation(); e.preventDefault();
  const p = ptrs.get(e.pointerId); p.lx = p.x; p.ly = p.y; p.x = e.clientX; p.y = e.clientY;
  if (!G) return;
  const rotatePart = MOB.sel && !M.handShapes.panel?.active && M.tool !== 'ik' && !(isNextStudio && MOB.clean);
  if (ptrs.size === 1) {
    const dx = p.x - p.lx, dy = p.y - p.ly;
    if (G.k === 'pend') {
      if (Math.hypot(p.x - G.x0, p.y - G.y0) < TAP_PX && !G.ikHit) return;
      if (G.ikHit) { G.k = 'ik'; ikBegin(G.ikHit, p.x, p.y); return; }
      if (rotatePart) { G.k = 'rot'; rotBegin(); gestureLabel(`转${M.J[MOB.sel].name}${(MOB.fine || MOB.fineLatch) ? ' · 细' : ''}`); rotDrag(p.x - G.x0, p.y - G.y0); return; }
      G.k = 'orbit'; orbitBy(p.x - G.x0, p.y - G.y0); return;
    }
    if (G.k === 'rot') rotDrag(dx, dy); else if (G.k === 'orbit') orbitBy(dx, dy); else if (G.k === 'ik') ikMove(p.x, p.y);
  } else if (ptrs.size === 2 && (G.k === 'two' || G.k === 'twist' || G.k === 'cam')) {
    const t = two(), L = G.last; let da = t.a - L.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    if (G.k === 'two') {
      let ta = t.a - G.a0; if (ta > Math.PI) ta -= 2 * Math.PI; if (ta < -Math.PI) ta += 2 * Math.PI;
      if (rotatePart && !hingeSel() && Math.abs(ta) > 0.12 && Math.abs(Math.log(t.d / G.d0)) < 0.12) { G.k = 'twist'; rotBegin(); gestureLabel(`拧${M.J[MOB.sel].name}（绕自身转）`); rotTwist(ta); G.last = t; return; }
      if (!rotatePart || Math.abs(Math.log(t.d / G.d0)) > 0.06 || Math.hypot(t.cx - G.c0[0], t.cy - G.c0[1]) > 16) { G.k = 'cam'; gestureLabel(''); }
      else return;
    }
    if (G.k === 'twist') rotTwist(da);
    else { zoomBy(t.d / L.d); panBy(t.cx - L.cx, t.cy - L.cy); }
    G.last = t;
  }
}
function onUp(e, cancel) {
  if (!ptrs.has(e.pointerId)) return; e.stopPropagation(); e.preventDefault();
  const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
  if (!G) return;
  if (G.k === 'pend' && !ptrs.size) { if (!cancel && Math.hypot(p.x - G.x0, p.y - G.y0) < TAP_PX) tap(p.x, p.y); G = null; return; }
  if (G.k === 'rot' || G.k === 'twist') { rotEnd(); gestureLabel(''); G = ptrs.size ? { k: 'done' } : null; return; }
  if (G.k === 'ik') { ikEnd(); G = ptrs.size ? { k: 'done' } : null; return; }
  if (!ptrs.size) { G = null; gestureLabel(''); } else G = { k: 'done' };
}
function tap(x, y) {
  if (M.handShapes.panel?.active || (isNextStudio && MOB.clean)) return;
  if (M.tool === 'ik') { const h = ikHit(x, y); if (h) { M.setIkEnd(h.e); selectM(h.e); return; } }
  const id = pickAt(x, y);
  if (id) selectM(id); else if (MOB.sel) deselect();
}

/* ---------- 每帧：选中高亮、放大镜 ---------- */
function frame() {
  if (!MOB.clean && MOB.sel && !M.handShapes.panel?.active && M.bones[MOB.sel] && !M.invOn) {
    const [a, b] = M.segOf(MOB.sel), d = b.clone().sub(a), L = Math.max(d.length(), .05), r = RAD[MOB.sel] * 0.9;
    selMesh.position.copy(a).addScaledVector(d, .5); selMesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); selMesh.scale.set(r, L, r); selMesh.visible = true;
  } else selMesh.visible = false;
  if (ik) drawLoupe();
}

/* ---------- 副页 ---------- */
function closeSheets() { app.classList.remove('m-lib', 'm-panel'); $('mMenu').hidden = true; $('mShare').hidden = true; }
function openSheet(k) {
  M.handShapes.panel?.close();
  closeSheets();
  if (isNextStudio && (k === 'menu' || k === 'poses')) {
    const menu = $('mMenu');
    menu.classList.toggle('m-pose-list', k === 'poses');
    menu.querySelector('.m-sheet-h b').textContent = k === 'poses' ? '选择姿势' : 'Pose Studio';
    menu.hidden = false;
    menu.querySelector('.m-sheet-b').scrollTop = 0;
    return;
  }
  if (k === 'lib') {
    app.classList.add('m-lib');
    if (isNextStudio) dispatchEvent(new Event('studio-library'));
  }
  else if (k === 'anno' || k === 'asset') { app.classList.add('m-panel'); PS.showTab(k); $('mPanelTitle').textContent = k === 'anno' ? '标注' : '名称 · 标签 · 备注'; }
  else if (k === 'menu') $('mMenu').hidden = false;
  else if (k === 'share') { $('mShare').hidden = false; $('mShOut').value = M.exportCode(); }
}
async function copyCode() {
  const code = M.exportCode(); $('mShOut').value = code;
  try { await navigator.clipboard.writeText(code); M.toast(`分享码已复制（${code.length} 个字符），到电脑上粘贴即可`); return true; }
  catch (e) { openSheet('share'); const t = $('mShOut'); t.focus(); t.select(); try { if (document.execCommand('copy')) { M.toast('分享码已复制'); return true; } } catch (_) { } M.toast('请在框里长按「全选 → 拷贝」'); return false; }
}
async function loadText(text) {
  text = (text || '').trim(); if (!text) { M.toast('没有内容'); return false; }
  if (text.startsWith('{') && text.includes('smplx-motion@')) {
    try { M.smplxImport?.loadData(text, 'SMPL-X'); closeSheets(); deselect(); return true; }
    catch (e) { M.toast('载入失败：' + (e.message || e)); return false; }
  }
  try {
    const r = await M.loadCode(text);
    if (r.kind === 'asset') { PS.lib?.adoptImported(r.meta); M.toast(`已载入「${r.meta.name || '未命名'}」，点${online ? '存本机' : '保存'}即可存进姿势库`); }
    else if (r.kind === 'project') M.toast(r.msg); else M.toast('姿势已载入');
    closeSheets(); deselect(); return true;
  } catch (e) { M.toast('载入失败：' + (e.message || e)); return false; }
}
async function pasteCode() {
  try { const t = await navigator.clipboard.readText(); if (t && /PS[AK]?1\.|#p=/.test(t)) return loadText(t); if (t) $('mShIn').value = t; } catch (e) { }
  openSheet('share'); $('mShIn').focus(); M.toast('剪贴板读不到：请把分享码粘贴到框里，再点「载入」'); return false;
}
function mobileHelp() {
  const d = document.createElement('div'); d.className = 'help m-help';
  d.innerHTML = `<ul>
${isNextStudio ? '<li>在「造型」里选穿搭、发型、表情、画风和场景。单指拖动画面转动视角，点右侧「姿势」可直接选择动作。</li>' : ''}
<li><b>选部位</b>：${isNextStudio ? '打开「摆姿」，点身体或骨架图上的关节。' : '点身体任意一段（命中范围已加粗），或在底部「骨架」菜单里直接点节点选中。'}选中会变橙色并轻震。</li>
<li><b>转它</b>：选中后，单指在画面<b>任何地方</b>拖——末端跟着手指在画面里摆；顺着肢体往外推 = 往屏幕里压，往回拉 = 朝你抬。</li>
<li><b>自转</b>：两根手指像拧瓶盖一样拧 = 绕肢体自身转（前臂旋前/旋后等）。</li>
<li><b>细调</b>：按住右下角「细」再拖，灵敏度变 1/4；轻点一下「细」锁定，再点解锁。切到底部「微调」菜单可用 X/Y/Z 滑条精调：横拖相对调节，手指上移更细（×1/4、×1/10），点数值可直接输入。</li>
<li><b>转上身 / 转下身</b>：抽屉顶上的开关，和电脑版一样（黄色 = 会动的一侧）。</li>
<li><b>拖手脚</b>：画面左下切到「拖手脚」，按住手/脚下方一点拖；真正的拖点在手指上方约 2 cm（十字），左上角放大镜看手指下面。</li>
<li><b>看</b>：点空白处取消选中；没选中时单指拖 = 转视角，双指捏 = 缩放，双指一起移 = 平移；${isNextStudio ? '左侧' : '顶上'} 正/侧/俯/3/4 一键视角；底部「工具」里也可点按或长按方向键微调镜头上下左右移动。</li>
<li><b>工具与布局</b>：底部「工具」菜单提供拍照、贴地、镜像、重置、固定支撑点、生理限位与分享码互传。按住底部菜单顶部的分界横条可上下拖拽，自由调整画面与菜单比例。${online ? '「云保存」把工程存入当前账号，「存本机」只存到此浏览器的姿势库。' : '顶栏「保存」存进姿势库。'}</li></ul>`;
  M.dialog({ title: '手机操作', body: d, buttons: [{ label: '好', primary: true }] });
}

/* ---------- 开关 ---------- */
function apply(on) {
  root.classList.toggle('m-on', on);
  if (!M) return;
  if (on === MOB.on) { sync(); return; }
  M.handShapes.panel?.close();
  M.groundContact?.exitFocus({ restoreCamera: true });
  MOB.on = on; M.MOBH.on = on; M.gizmo.enabled = !on && (M.viewOverlay?.gizmo ?? true);
  ptrs.clear(); G = null; rot = null; ik = null;
  if (on) { MOB.sel = null; M.unmark(); if (M.tool !== 'rotate' && M.tool !== 'ik') M.setTool('rotate'); closeSheets(); setTab(isNextStudio ? 'wardrobe' : 'skel'); sync(); setTimeout(refit, 60); }
  else {
    if (isNextStudio) { MOB.clean = false; $('stage').classList.remove('m-clean-preview'); }
    else if (MOB.clean) { MOB.clean = false; M.viewOverlay?.setMarkers(true, { silent: true }); if (M.viewOverlay?.balGroup) M.viewOverlay.balGroup.visible = $('tgBalance')?.classList.contains('on') ?? true; if (M.groundContact) M.groundContact.setOverlayEnabled($('tgContact')?.classList.contains('on') ?? true, { silent: true }); }
    closeSheets(); selMesh.visible = false; $('mCursor').hidden = true; $('mLoupe').hidden = true; if ($('mBubble')) $('mBubble').hidden = true;
    const s = M.selected; if (s) for (const j of M.JOINTS) j.marker.material = j.id === s ? M.markerSelMat : M.markerMat;
    M.gizmo.getHelper().visible = !!M.gizmo.object && (M.viewOverlay?.gizmo ?? true);
  }
  if (isNextStudio) dispatchEvent(new CustomEvent('studio-mobile-ready', { detail: on }));
  setTimeout(() => dispatchEvent(new Event('resize')), 0);
}
window.__psMobile = {
  get on() { return MOB.on; }, set(v) { LS.set('ps4-mobile', v ? '1' : '0'); apply(!!v); if (M) M.toast(v ? '已切到手机操作模式' : '已切到电脑版界面'); }, auto() { LS.set('ps4-mobile', null); apply(want()); },
  state: () => ({ on: MOB.on, sel: MOB.sel, fine: MOB.fine || MOB.fineLatch, gesture: G?.k || null, tool: M?.tool, drawer: MOB.drawer, tab: MOB.tab }),
  pickAt: (x, y) => pickAt(x, y), select: (id, opt) => selectM(id, { buzz: false, ...opt }), deselect, setFine: v => { MOB.fineLatch = !!v; sync(); }, setTab, copyCode, loadText, openSheet, closeSheets, IK_OFF,
  ikCursor: () => ik?.cur || null, fitMobile,
};

/* ---------- 启动 ---------- */
apply(want());
let rz = 0, lastOri = null; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (forced() == null) apply(autoWant()); const o = innerWidth > innerHeight; if (MOB.on && !o) applySavedDrawerH(); if (MOB.on && M && lastOri !== null && o !== lastOri) refit(); lastOri = o; }, 200); });
function drawerBounds() {
  const topH = $('mTop')?.getBoundingClientRect().height || 52;
  const avail = Math.max(320, (online ? app.clientHeight : innerHeight) - topH);
  if (isNextStudio) {
    const safe = parseFloat(getComputedStyle($('mDrawer')).paddingBottom) || 0;
    const minH = online ? Math.min(innerHeight * .42, innerHeight * .34 + 106) : innerHeight * .34 + 106;
    return { avail, colH: 62 + safe, minH: Math.ceil(minH + safe), maxH: Math.round(avail * .72) };
  }
  return { avail, colH: 62, minH: Math.min(220, Math.round(avail * 0.28)), maxH: Math.round(avail * 0.72) };
}
function applyDrawerH(px) {
  const { minH, maxH } = drawerBounds();
  const h = Math.round(Math.max(minH, Math.min(maxH, px)));
  root.style.setProperty('--m-drawer-h', h + 'px');
  return h;
}
function applySavedDrawerH() {
  const raw = parseFloat(LS.get('ps4-m-drawer-r'));
  if (!Number.isFinite(raw) || raw < 0.2 || raw > 0.75) { root.style.removeProperty('--m-drawer-h'); return; }
  applyDrawerH(raw * drawerBounds().avail);
}
function fitMobile(view) {
  if (view) M.fitView(view); else M.fitCurrent();
  // The joint bounds omit the volume of the hair and shoe soles.
  if (isNextStudio) M.zoomCamera(.93);
}
function refit() {
  // Layout changes must never replace a saved project camera. New online
  // projects fit once, before the editor starts observing changes.
  if (online || !MOB.on || !M || !M.bones.pelvis) return;
  dispatchEvent(new Event('resize'));
  requestAnimationFrame(() => { if (MOB.on && !M.handShapes.panel?.active) fitMobile(); });
}
// iOS：禁止双指缩放整页、双击缩放
document.addEventListener('gesturestart', e => { if (MOB.on) e.preventDefault(); });
document.addEventListener('touchmove', e => { if (MOB.on && e.touches.length > 1) e.preventDefault(); }, { passive: false });
let lastTouchEnd = 0, lastTouchTarget = null; document.addEventListener('touchend', e => { if (!MOB.on) return; const n = Date.now(); if (lastTouchTarget === e.target && n - lastTouchEnd < 320 && !e.target.closest('button,a,input,textarea,select,label,.wd-chip')) e.preventDefault(); lastTouchEnd = n; lastTouchTarget = e.target; }, { passive: false });

(function wait() {
  const S = window.__poseStudio; if (!S?.ready || !S.mob) { setTimeout(wait, 80); return; }
  M = S.mob; PS = S.PS;
  const wardrobe = hasWardrobeEntry(S);
  const hasHair = !!M.hair?.available;
  buildDom(wardrobe, hasHair, S.art.catalog);
  if (wardrobe && !isNextStudio) mountWardrobe($('mWardrobePanel'));
  wire(); MOB.ready = true;
  M.helpers.add(selMesh); M.MOBH.frame = frame;
  const on = want(); MOB.on = !on; apply(on);
  if (on && (!isNextStudio || QS.has('joint')) && M.selected === QS.get('joint')) selectM(M.selected, { buzz: false });
  // 手机上第一次打开：电脑版「新版说明」（讲快捷键）换成手机手势说明
  if (on && !$('modal').hidden && /新版说明/.test($('modalTitle').textContent)) { M.closeModal(true); if (!isNextStudio) mobileHelp(); }
})();

function wire() {
  const stage = $('stage');
  stage.addEventListener('pointerdown', onDown, true);
  stage.addEventListener('pointermove', e => { if (MOB.on && e.target === M.cvs && ptrs.size) onMove(e); }, true);
  stage.addEventListener('pointerup', e => { if (MOB.on) onUp(e); }, true);
  stage.addEventListener('pointercancel', e => { if (MOB.on) onUp(e, true); }, true);
  stage.addEventListener('pointerleave', e => { if (MOB.on && e.target === M.cvs && ptrs.size) e.stopPropagation(); }, true);
  // 顶栏
  mirrorAttr($('undo'), $('mUndo'), 'disabled'); mirrorAttr($('redo'), $('mRedo'), 'disabled');
  mirrorAttr($('docName'), $('mDocName'), 'text'); mirrorAttr($('docDirty'), $('mDirty'), 'hidden');
  $('mUndo').onclick = () => { $('undo').click(); deselectIfGone(); }; $('mRedo').onclick = () => { $('redo').click(); deselectIfGone(); };
  $('mSave').onclick = () => $('saveBtn').click();
  $('mMenuBtn').onclick = () => openSheet('menu'); $('mShareBtn').onclick = () => openSheet('share'); $('mDoc').onclick = () => openSheet('asset');
  // 视角
  document.querySelectorAll('#mViews [data-mv]').forEach(b => b.onclick = () => { fitMobile(b.dataset.mv); clearViewOn(); b.classList.add('on'); });
  $('mFit').onclick = () => fitMobile();
  {
    const bindHold = (el, stepFn, holdFn) => {
      let timer = 0, raf = 0, last = 0, pid = null;
      const stop = () => {
        if (timer) { clearTimeout(timer); timer = 0; }
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        pid = null;
        el.classList.remove('holding');
      };
      const tick = ts => {
        if (pid == null) return;
        const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000));
        last = ts;
        if (dt > 0) holdFn(dt);
        raf = requestAnimationFrame(tick);
      };
      el.addEventListener('pointerdown', e => {
        if (e.button > 0) return;
        e.preventDefault(); e.stopPropagation();
        stop();
        pid = e.pointerId;
        try { el.setPointerCapture(e.pointerId); } catch {}
        el.classList.add('holding');
        stepFn();
        timer = setTimeout(() => {
          timer = 0;
          if (pid == null) return;
          last = performance.now();
          raf = requestAnimationFrame(tick);
        }, 160);
      });
      el.addEventListener('pointerup', e => { if (pid === e.pointerId) stop(); });
      el.addEventListener('pointercancel', stop);
      el.addEventListener('lostpointercapture', stop);
      addEventListener('blur', stop);
    };
    const M_DIRS = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };
    document.querySelectorAll('#mPaneTool [data-mcpan]').forEach(b => {
      const [dx, dy] = M_DIRS[b.dataset.mcpan] || [0, 0];
      bindHold(b, () => { M.panCamera(dx * 0.055, dy * 0.055); clearViewOn(); }, dt => { M.panCamera(dx * 0.55 * dt, dy * 0.55 * dt); clearViewOn(); });
    });
    document.querySelectorAll('#mPaneTool [data-mczoom]').forEach(b => {
      const dir = Number(b.dataset.mczoom) || 1;
      bindHold(b, () => { M.zoomCamera(dir > 0 ? 1.12 : 1 / 1.12); clearViewOn(); }, dt => { M.zoomCamera(Math.pow(1.75, dir * dt)); clearViewOn(); });
    });
    if ($('mCamFit')) $('mCamFit').onclick = () => fitMobile();
  }
  // 模式
  document.querySelectorAll('#mMode [data-mm]').forEach(b => b.onclick = () => {
    if (b.dataset.mm === 'ik') { M.setTool('ik'); MOB.sel = M.selected; M.toast('拖手脚：按住手/脚下方一点拖，十字是真正的拖点'); }
    else { M.setTool('rotate'); if (MOB.sel) M.select(MOB.sel); }
    sync();
  });
  // 细
  const fine = $('mFine'); let fT = 0, fUsed = false;
  fine.addEventListener('pointerdown', e => { e.preventDefault(); fT = performance.now(); fUsed = !!G; MOB.fine = true; sync(); if (G?.k === 'rot') gestureLabel(`转${M.J[MOB.sel].name} · 细`); });
  const fineUp = () => { if (!MOB.fine) return; MOB.fine = false; if (performance.now() - fT < 260 && !fUsed && !G) MOB.fineLatch = !MOB.fineLatch; sync(); };
  fine.addEventListener('pointerup', fineUp); fine.addEventListener('pointercancel', fineUp); fine.addEventListener('pointerleave', fineUp);
  fine.addEventListener('contextmenu', e => e.preventDefault());
  // 抽屉展开/收起 + 顶部把手长按拖拽自由调节高度
  $('mSide').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { document.querySelector(`#sideTg [data-side=${b.dataset.s}]`).click(); sync(); });
  const setDrawer = v => {
    if (!v) M.handShapes.panel?.close();
    MOB.drawer = v; app.classList.toggle('m-collapsed', !v);
    if (isNextStudio) $('mCollapse').setAttribute('aria-label', v ? '收起' : '展开');
    setTimeout(() => dispatchEvent(new Event('resize')), 0); setTimeout(refit, 240);
  };
  $('mCollapse').onclick = () => setDrawer(!MOB.drawer);
  applySavedDrawerH();
  const h = $('mHandle'), drw = $('mDrawer'); let hd = null, hRaf = 0;
  const schedResize = () => { if (hRaf) return; hRaf = requestAnimationFrame(() => { hRaf = 0; dispatchEvent(new Event('resize')); }); };
  h.addEventListener('pointerdown', e => {
    if (e.button > 0 || innerWidth > innerHeight) return;
    e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch (_) { }
    hd = { id: e.pointerId, y0: e.clientY, h0: drw.getBoundingClientRect().height, wasCol: !MOB.drawer, moved: false, h: drw.getBoundingClientRect().height };
  });
  h.addEventListener('pointermove', e => {
    if (!hd || hd.id !== e.pointerId) return;
    const dy = e.clientY - hd.y0;
    if (!hd.moved) {
      if (Math.abs(dy) < 5) return;
      hd.moved = true; drw.classList.add('resizing');
      try { navigator.vibrate?.(8); } catch (_) { }
      if (hd.wasCol && dy < 0) app.classList.remove('m-collapsed');
    }
    const { colH, minH, maxH } = drawerBounds();
    const nh = Math.round(Math.max(colH, Math.min(maxH, hd.h0 - dy)));
    hd.h = nh;
    if (nh > colH + 14) app.classList.remove('m-collapsed');
    root.style.setProperty('--m-drawer-h', nh + 'px');
    drw.classList.toggle('will-collapse', nh < minH - 44);
    schedResize();
  });
  const handleUp = (e, cancel) => {
    if (!hd || hd.id !== e.pointerId) return;
    const d = hd; hd = null;
    drw.classList.remove('resizing', 'will-collapse');
    if (!d.moved) { if (!cancel) setDrawer(!MOB.drawer); return; }
    const { avail, minH, maxH } = drawerBounds();
    if (d.h < minH - 44) {
      applySavedDrawerH();
      setDrawer(false);
    } else {
      const fh = Math.round(Math.max(minH, Math.min(maxH, d.h)));
      root.style.setProperty('--m-drawer-h', fh + 'px');
      LS.set('ps4-m-drawer-r', (fh / avail).toFixed(4));
      MOB.drawer = true; app.classList.remove('m-collapsed');
      if (isNextStudio) $('mCollapse').setAttribute('aria-label', '收起');
      setTimeout(() => dispatchEvent(new Event('resize')), 0);
      setTimeout(refit, 120);
    }
  };
  h.addEventListener('pointerup', e => handleUp(e, false));
  h.addEventListener('pointercancel', e => handleUp(e, true));
  h.addEventListener('lostpointercapture', e => handleUp(e, true));
  $('mTabs').querySelectorAll('[data-mtab]').forEach(b => b.onclick = () => {
    if (isNextStudio && !MOB.drawer) setDrawer(true);
    setTab(b.dataset.mtab); sync();
  });
  if (isNextStudio) {
    $('mPosePick').onclick = () => openSheet('poses');
    const sections = $('mStudioSections').querySelectorAll('[data-studio-section]');
    addEventListener('studio-section', ({ detail }) => {
      for (const item of sections) item.setAttribute('aria-pressed', String(item.dataset.studioSection === detail));
      $('mStudioMount').scrollTop = 0;
    });
    for (const button of sections) button.onclick = () =>
      dispatchEvent(new CustomEvent('studio-section', { detail: button.dataset.studioSection }));
  }
  $('mGoTune').onclick = () => { setTab('tune'); sync(); };
  $('mToSkel').onclick = () => { setTab('skel'); sync(); };
  $('mReset').onclick = () => $('resetOne').click(); $('mOther').onclick = () => $('copySide').click();
  const handShape = $('mHandShape');
  Object.entries(M.handShapes.presets).forEach(([key, title]) => handShape.add(new Option(title, key)));
  if (M.handShapes.panel) {
    const custom = new Option('自定义', 'custom');
    custom.disabled = true;
    handShape.add(custom);
  }
  handShape.onchange = () => M.handShapes.set(M.handShapes.sideForJoint(MOB.sel), handShape.value);
  if ($('mContactPlant')) $('mContactPlant').onclick = () => { M.groundContact?.plantFlat(MOB.sel); sync(); };
  if ($('mContactFocus')) $('mContactFocus').onclick = () => { M.groundContact?.enterFocus(MOB.sel); sync(); };
  if ($('mContactPin')) $('mContactPin').onclick = () => { M.groundContact?.togglePinFor(MOB.sel); sync(); };
  {
    const rng = $('mChestRng'); let ed = false;
    const start = () => { if (!ed) { M.pause(); M.beginEdit(); M.chestBegin(); ed = true; } };
    const done = () => { if (ed) { ed = false; M.chestEnd(); M.endEdit(); rng.value = '0'; sync(); } };
    rng.addEventListener('input', () => { start(); M.applyChestDelta(+rng.value / 100); M.refreshUI(true); });
    rng.addEventListener('change', done); rng.addEventListener('pointerup', done); rng.addEventListener('pointercancel', done);
    const nudge = dv => { M.pause(); M.beginEdit(); M.chestBegin(); M.applyChestDelta(dv / 100); M.chestEnd(); M.endEdit(); M.refreshUI(true); sync(); };
    $('mChestDown').onclick = () => nudge(-22);
    $('mChestUp').onclick = () => nudge(22);
  }
  if (M.scapula03) {
    const rng = $('mScapRng');
    let initial = null;
    const adjust = value => {
      if (initial === null) {
        M.pause();
        initial = M.scapulaValue();
        M.beginEdit();
        M.scapulaBegin();
      }
      M.applyScapula(Math.max(-1, Math.min(1, value)));
      M.refreshUI(true);
    };
    const finish = () => {
      if (initial === null) return;
      initial = null;
      M.scapulaEnd();
      M.endEdit();
      sync();
    };
    const cancel = () => {
      if (initial !== null) adjust(initial);
      finish();
    };
    rng.addEventListener('input', () => adjust(+rng.value / 100));
    for (const event of ['change', 'pointerup', 'lostpointercapture', 'blur']) rng.addEventListener(event, finish);
    rng.addEventListener('pointercancel', cancel);
    rng.addEventListener('keydown', e => { if (e.key === 'Escape') cancel(); });
    const set = value => { adjust(value); finish(); };
    $('mScapDown').onclick = () => set(M.scapulaValue() - .15);
    $('mScapUp').onclick = () => set(M.scapulaValue() + .15);
    $('mScapReset').onclick = () => set(0);
  }
  $('mPhotoBtn').onclick = () => M.doExport('photo');
  if ($('mCleanBtn')) $('mCleanBtn').onclick = () => {
    if (isNextStudio) { studioEdit(MOB.clean); return; }
    MOB.clean = !MOB.clean;
    M.viewOverlay?.setMarkers(!MOB.clean, { silent: true });
    if (M.viewOverlay?.balGroup) M.viewOverlay.balGroup.visible = !MOB.clean && ($('tgBalance')?.classList.contains('on') ?? true);
    if (M.groundContact) {
      if (MOB.clean) M.groundContact.exitFocus({ restoreCamera: true });
      M.groundContact.setOverlayEnabled(!MOB.clean && ($('tgContact')?.classList.contains('on') ?? true), { silent: true });
    }
    M.toast(MOB.clean ? '纯净预览：已隐藏骨骼点与选区（再点恢复）' : '已恢复骨骼显示');
    sync();
  };
  if (M.hair?.available && $('mHairStyles')) {
    const hApi = M.hair;
    const hairButtons = featured => hApi.styles.filter(s => !!s.featured === featured).map(s =>
      `<button type="button" data-mhs="${s.id}">${s.name}</button>`).join('');
    $('mHairStyles').innerHTML = `${hairButtons(true)}
      <details class="hair-more"><summary>更多发型</summary><div class="m-hair-styles">${hairButtons(false)}</div></details>`;
    $('mHairCols').innerHTML = hApi.colors.map(c => `<button type="button" data-mhc="${c.id}" title="${c.name}"><i style="background:${c.hex}"></i><span>${c.name}</span></button>`).join('');
    $('mHairCaps').innerHTML = hApi.caps.map(c => `<button type="button" data-mcap="${c.id}" title="${c.name}"><i style="background:${c.hex}"></i><span>${c.name}</span></button>`).join('');
    $('mHairStyles').querySelectorAll('[data-mhs]').forEach(b => { b.onclick = () => { hApi.set({ style: b.dataset.mhs }); sync(); }; });
    $('mHairCols').querySelectorAll('[data-mhc]').forEach(b => { b.onclick = () => { hApi.set({ color: b.dataset.mhc }); sync(); }; });
    $('mHairCaps').querySelectorAll('[data-mcap]').forEach(b => { b.onclick = () => { hApi.set({ cap: b.dataset.mcap }); sync(); }; });
    addEventListener('ps-hair', sync);
  }
  $('mPhotoTool').onclick = () => M.doExport('photo');
  $('mGround').onclick = () => $('groundBtn').click(); $('mResetAll').onclick = () => $('resetAll').click();
  $('mMirror').onclick = () => M.dialog({ title: '镜像', desc: '整个姿势的左右两侧。', buttons: [{ label: '左 → 右', fn: () => $('mirrorLR').click() }, { label: '右 → 左', fn: () => $('mirrorRL').click() }, { label: '左右互换', primary: true, fn: () => $('mirrorAll').click() }] });
  const pinSel = $('pinSel'), mPin = $('mPin');
  const syncPinOptions = () => {
    mPin.replaceChildren(...Array.from(pinSel.options, option => option.cloneNode(true)));
    mPin.value = pinSel.value;
    sync();
  };
  syncPinOptions();
  mPin.onchange = e => { pinSel.value = e.target.value; pinSel.dispatchEvent(new Event('change')); sync(); };
  const supportChoices = $('mSupportChoices');
  const syncMultiSupport = () => {
    const state = M.support.state();
    $('mSupportToggle').checked = state.enabled;
    supportChoices.hidden = !state.enabled;
    mPin.disabled = state.enabled;
    for (const input of supportChoices.querySelectorAll('input')) {
      input.checked = state.selected.includes(input.value);
      input.closest('label').hidden = !state.options.some(o => o.id === input.value);
    }
    const status = $('mSupportStatus');
    if (status.textContent !== state.text) status.textContent = state.text;
    status.classList.toggle('warn', state.warn);
  };
  $('mSupportToggle').onchange = e => M.support.setEnabled(e.target.checked);
  supportChoices.onchange = e => {
    if (e.target.matches('input')) M.support.setSelected([...supportChoices.querySelectorAll('input:checked')].map(input => input.value));
  };
  syncMultiSupport();
  addEventListener('pose-supports', syncMultiSupport);
  $('mLimit').onchange = e => { $('limitToggle').checked = e.target.checked; $('limitToggle').dispatchEvent(new Event('change')); };
  $('mRomProf').onclick = () => {
    const rm = window.__poseStudio?.rom; if (!rm) return;
    const order = ['guard', 'trainer', 'normal'];
    const next = order[(order.indexOf(rm.prof) + 1) % order.length];
    rm.setTable({ prof: next }); sync();
  };
  document.querySelectorAll('#mArtSeg button').forEach(b => { b.onclick = () => { window.__poseStudio?.art?.set(b.dataset.art); sync(); }; });
  addEventListener('ps-art', sync);
  document.querySelectorAll('#mSceneSeg button').forEach(b => { b.onclick = () => { window.__poseStudio?.scene?.set(b.dataset.sc); sync(); }; });
  addEventListener('ps-scene', sync);
  if ($('mFloorCamBtn')) $('mFloorCamBtn').onclick = () => { M.cameraRig?.toggleFloorCam(); sync(); };
  if ($('mFloorPlaceBtn')) $('mFloorPlaceBtn').onclick = () => { closeSheets(); M.cameraRig?.startPlacement(); sync(); };
  if ($('mBulletBtn')) $('mBulletBtn').onclick = () => { closeSheets(); M.cameraRig?.bulletTime?.toggle(); sync(); };
  document.querySelectorAll('#mLensSeg button').forEach(b => { b.onclick = () => { M.cameraRig?.setLens(b.dataset.mlens); sync(); }; });
  document.querySelectorAll('#mRollSeg button').forEach(b => { b.onclick = () => { M.cameraRig?.setRollDeg(+b.dataset.mroll, { silent: false }); sync(); }; });
  addEventListener('ps-lens', sync);
  if (M.face && !isNextStudio) {
    const fApi = M.face;
    const mkPresets = elBox => {
      if (!elBox) return;
      elBox.innerHTML = fApi.presets.map(p => `<button type="button" data-fp="${p.id}">${fApi.svg(p)}<span>${p.name}</span></button>`).join('');
      elBox.querySelectorAll('[data-fp]').forEach(b => { b.onclick = () => { fApi.setPreset(b.dataset.fp); sync(); }; });
    };
    mkPresets($('mFacePresetGrid'));
    mkPresets($('mFaceTunePresets'));
    for (const [selEl, list, key] of [
      [$('mFaceEye'), fApi.eyes, 'eye'],
      [$('mFaceMouth'), fApi.mouths, 'mouth'],
      [$('mFaceBrow'), fApi.brows, 'brow'],
      [$('mFaceTuneEye'), fApi.eyes, 'eye'],
      [$('mFaceTuneMouth'), fApi.mouths, 'mouth'],
      [$('mFaceTuneBrow'), fApi.brows, 'brow'],
    ]) {
      if (!selEl) continue;
      list.forEach(x => selEl.add(new Option(x.name, x.id)));
      selEl.onchange = () => { fApi.set({ [key]: selEl.value }); sync(); };
    }
    addEventListener('ps-face', sync);
  }
  $('mCopyCode').onclick = copyCode; $('mPasteCode').onclick = pasteCode;
  if ($('mImportSmplx')) $('mImportSmplx').onclick = () => { closeSheets(); M.smplxImport?.pickFile(); };
  // 手机专属骨架图：取离按下点最近的关节点（30 px 内），点中后保持在骨架页便于连续选关节或直接画面拖转
  {
    const bm = buildRigMap();
    let pd = null; bm.addEventListener('pointerdown', e => { pd = [e.clientX, e.clientY, performance.now()]; });
    bm.addEventListener('click', e => {
      const [px, py] = pd && performance.now() - pd[2] < 1500 && Math.hypot(pd[0] - e.clientX, pd[1] - e.clientY) < 40 ? pd : [e.clientX, e.clientY]; pd = null;
      let best = null, bd = 30;
      for (const b of bm.querySelectorAll('.jp')) {
        const r = b.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - px, r.top + r.height / 2 - py);
        if (d < bd) { bd = d; best = b; }
      }
      if (best) { if (M.tool === 'ik') M.setTool('rotate'); selectM(best.dataset.id, { toTune: false }); }
    });
    $('mMap').appendChild(bm);
  }
  // 副页
  document.querySelectorAll('.m-close').forEach(b => b.onclick = closeSheets);
  $('mMenu').querySelectorAll('[data-mm2]').forEach(b => b.onclick = () => {
    const k = b.dataset.mm2;
    if (['lib', 'anno', 'asset', 'share'].includes(k)) openSheet(k);
    else if (k === 'photo' || k === 'png' || k === 'pngbg' || k === 'hark') { closeSheets(); M.doExport(k); }
    else if (k === 'theme') { $('themeBtn').click(); }
    else if (k === 'help') { closeSheets(); mobileHelp(); }
    else if (k === 'desktop') { closeSheets(); window.__psMobile.set(false); }
  });
  for (const src of $('bodyMenu')?.querySelectorAll('button') || []) {
    $('mBodyTitle').hidden = false;
    const item = el(`<button>${ICO('person')}<span><b></b></span></button>`);
    if (src.dataset.body) item.dataset.body = src.dataset.body;
    else if (src.id === 'inspectBodyBtn') item.id = 'mInspectBodyBtn';
    const syncLabel = () => { item.querySelector('b').textContent = src.textContent; };
    syncLabel();
    if (!src.dataset.body) new MutationObserver(syncLabel).observe(src, { childList: true });
    item.onclick = () => { closeSheets(); src.click(); };
    $('mBodyList').append(item);
  }
  const nb = $('mNewBaseList'), nk = $('mNewBboyList');
  for (const b of $('newMenu').querySelectorAll('button')) { const c = b.cloneNode(true); c.onclick = () => { closeSheets(); b.click(); }; (b.dataset.grp === 'base' ? nb : nk).appendChild(c); }
  for (const id of ['addNoteBtn', 'addArrowBtn']) $(id).addEventListener('click', () => { if (MOB.on) { closeSheets(); deselect(); } });   // 加标注：收起副页，点身上（触摸直接交给原来的标注逻辑）
  $('mShCopy').onclick = copyCode; $('mShPaste').onclick = pasteCode; $('mShLoad').onclick = () => loadText($('mShIn').value);
  $('mShOut').addEventListener('focus', e => setTimeout(() => e.target.select(), 0));
  // 姿势库：点卡片打开后回到画面
  $('libGrid').addEventListener('click', e => { if (MOB.on && e.target.closest('.card') && !e.target.closest('.more, .cardmenu') && !document.getElementById('lib').classList.contains('trash')) setTimeout(() => { if ($('modal').hidden) { closeSheets(); deselect(); } }, 60); });
  PS.on('change', sync); PS.on('base', () => { deselect(); });
  new MutationObserver(syncPinOptions).observe(pinSel, { childList: true, subtree: true, attributes: true, characterData: true });
  pinSel.addEventListener('change', sync); $('limitToggle').addEventListener('change', sync);
  new MutationObserver(() => { $('mMenu').querySelector('[data-mm2=theme] b').textContent = root.dataset.theme === 'dark' ? '切到浅色界面' : '切到深色界面'; }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  $('mMenu').querySelector('[data-mm2=theme] b').textContent = root.dataset.theme === 'dark' ? '切到浅色界面' : '切到深色界面';
}
function deselectIfGone() { /* 撤销后保持选中（部位还在），只刷新 */ sync(); }
