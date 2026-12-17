export function documentFor({cpe}) {
  const time = new Date(cpe.lastInform)
  const doc = {
    _id: cpe.id, _tags: cpe.tags, _lastInform: time,
    _deviceId: {_SerialNumber: cpe.serial, _Manufacturer: cpe.manufacturer, _ProductClass: cpe.model}
  }
  for (const [path, value] of Object.entries(cpe.fields)) {
    const parts = path.split('.')
    const name = parts.pop()
    let node = doc
    for (const part of parts) node = node[part] ??= {}
    node[name] = {_value: value, _timestamp: time}
  }
  return doc
}
