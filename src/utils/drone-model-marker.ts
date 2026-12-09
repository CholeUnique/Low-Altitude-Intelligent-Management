import {
  ACESFilmicToneMapping, DirectionalLight, Group, HemisphereLight,
  Mesh, OrthographicCamera, Scene, WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import droneModelUrl from '@/assets/models/drone-map.glb?url'

export interface DroneModelMarker {
  element: HTMLElement
  setHeading(degrees: number): void
  dispose(): void
}

// Keep a small CPU copy between videos; each mounted marker owns its GPU resources.
let modelBytes: Promise<ArrayBuffer> | undefined
function readModel() {
  return modelBytes ??= fetch(droneModelUrl).then(response => {
    if (!response.ok) throw new Error('Drone model could not be loaded')
    return response.arrayBuffer()
  }).catch(error => { modelBytes = undefined; throw error })
}

export function mountDroneModel(element: HTMLElement): DroneModelMarker {
  let renderer: WebGLRenderer | undefined, model: Group | undefined, disposed = false
  let heading = 0, renderedHeading: number | undefined
  const scene = new Scene()
  const camera = new OrthographicCamera(-1.35, 1.35, 1.35, -1.35, .1, 30)
  // The map is north-up: use a vertical camera, rather than an oblique product view.
  camera.position.set(0, 5, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  scene.add(new HemisphereLight(0xe5f5ff, 0x5c6b7e, 3))
  const key = new DirectionalLight(0xffffff, 4)
  key.position.set(-3, 5, 4)
  scene.add(key)
  const rim = new DirectionalLight(0x83dfff, 2)
  rim.position.set(3, 2, -4)
  scene.add(rim)

  function releaseModel(root: Group) {
    root.traverse(object => {
      if (!(object instanceof Mesh)) return
      object.geometry.dispose()
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose()
    })
  }
  function render() {
    if (disposed || !model || !renderer || renderedHeading === heading) return
    // Rotate in 3D, leaving Leaflet's outer positioning transform untouched.
    // This asset's nose is +Z; north in the map camera is -Z.
    model.rotation.y = Math.PI - heading * Math.PI / 180
    renderer.render(scene, camera)
    renderedHeading = heading
  }
  element.dataset.modelState = 'loading'
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(52, 52)
    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.3
    renderer.domElement.className = 'projection-drone-canvas'
    renderer.domElement.setAttribute('aria-label', '三维无人机模型')
    element.appendChild(renderer.domElement)
    void readModel().then(bytes => new GLTFLoader().parseAsync(bytes, '')).then(gltf => {
      if (disposed) { releaseModel(gltf.scene); return }
      const pose=gltf.asset.extras?.mapMarker as {pivot?:number[];levelPitchDegrees?:number}|undefined
      const pivot=pose?.pivot||[0,0,0]
      // GPS is at the four rotor hubs' centre, not the asymmetric geometry bounds.
      gltf.scene.position.set(-pivot[0]!, -pivot[1]!, -pivot[2]!)
      const level=new Group()
      level.rotation.x=(pose?.levelPitchDegrees||0)*Math.PI/180
      level.add(gltf.scene)
      model=new Group()
      model.add(level)
      scene.add(model)
      render()
      element.dataset.modelState = 'ready'
    }).catch(() => { if (!disposed) element.dataset.modelState = 'unavailable' })
  } catch {
    element.dataset.modelState = 'unavailable'
    renderer?.dispose()
    renderer = undefined
  }

  return {
    element,
    setHeading(degrees) {
      if (!Number.isFinite(degrees)) return
      heading = ((degrees % 360) + 360) % 360
      renderer?.domElement.setAttribute('data-flight-heading',String(heading))
      render()
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (model) releaseModel(model)
      renderer?.dispose()
      renderer?.forceContextLoss()
      renderer?.domElement.remove()
    },
  }
}
