// One-time rebuild inside a clean working directory, never needed to publish posts.
// npm install --ignore-scripts --no-audit esbuild@0.28.2 three@0.188.0 qrcode-generator@2.0.4
// node <checkout>/tools/vendor.mjs
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const {buildSync}=createRequire(resolve('package.json'))('esbuild')
const license=readFileSync('node_modules/three/LICENSE','utf-8')
const qr=license.replace(/^Copyright.*$/m,'Copyright (c) 2009 Kazuhiko Arase')
for(const [name,input,notice] of [
 ['qr','export {default} from "qrcode-generator"','qrcode-generator 2.0.4\n'+qr],
 ['mesh',[
  'export {WebGLRenderer,Scene,Color,PerspectiveCamera,AmbientLight,HemisphereLight,DirectionalLight,Box3,Vector3,Group,Mesh,MeshStandardMaterial,DoubleSide,SRGBColorSpace,LoadingManager,AnimationMixer,Clock} from "three"',
  'export {OrbitControls} from "three/addons/controls/OrbitControls.js"',
  'export {GLTFLoader} from "three/addons/loaders/GLTFLoader.js"',
  'export {STLLoader} from "three/addons/loaders/STLLoader.js"'
 ].join('\n'),'three.js r188\n'+license]
])buildSync({
 stdin:{contents:input,resolveDir:process.cwd()},outfile:fileURLToPath(new URL('../public/'+name+'.min.js', import.meta.url)),
 platform:'browser',bundle:true,target:'es2020',format:'esm',minify:true,legalComments:'inline',
 banner:{js:'/*! '+notice.trim()+' */'}
})

