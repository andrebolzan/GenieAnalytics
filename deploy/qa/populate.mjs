import { MongoClient } from 'mongodb'
import { seed } from './seed.mjs'
import { documentFor } from './convert.mjs'

const env = process.env
const client = new MongoClient('mongodb://mongo/admin', {
  auth: {username: env.QA_ROOT_USER, password: env.QA_ROOT_PASS}
})
try {
  const db = client.db('fleet_dev')
  const devices = db.collection('devices')
  const docs = seed(new Date().toISOString()).devices.map(documentFor)
  await devices.bulkWrite(docs.map(doc => ({
    updateOne: {filter: {_id: doc._id}, update: {$setOnInsert: doc}, upsert: true}
  })))
  if (await devices.countDocuments() !== 100) throw new Error()
  if (!(await db.command({usersInfo: env.QA_READER})).users.length) {
    await db.command({createUser: env.QA_READER, pwd: env.QA_READ_PASS, roles: ['read']})
  }
} catch {
  console.error('Falha ao preparar a base QA')
  process.exitCode = 1
} finally {
  await client.close()
}
