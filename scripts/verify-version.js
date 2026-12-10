const { MongoClient, ObjectId } = require("mongodb")

async function main() {
  const client = new MongoClient("mongodb://127.0.0.1:27017")
  await client.connect()

  const db = client.db("blog_system")
  const post = await db.collection("posts").findOne(
    { _id: new ObjectId("6b14628116522aff4b53265f") },
    { projection: { title: 1, version: 1, updated_at: 1 } }
  )
  const historyCount = await db.collection("post_history").countDocuments({
    post_id: new ObjectId("6b14628116522aff4b53265f")
  })

  console.log(JSON.stringify({ post, historyCount }, null, 2))
  await client.close()
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
