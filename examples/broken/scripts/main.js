// Keep the model URL relative to this ES module.
const model = new URL('../models/peak.gltf', import.meta.url)
const link = document.createElement('a')
link.href = model.href
link.textContent = 'View triangle model'
document.body.append(link)
