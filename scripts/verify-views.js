const { MongoClient, ObjectId } = require("mongodb")

async function main() {
  const client = new MongoClient("mongodb://127.0.0.1:27017")
  await client.connect()

  const post = await client.db("blog_system").collection("posts").findOne(
    { _id: new ObjectId("6b14628116522aff4b53265f") },
    { projection: { title: 1, statistics: 1 } }
  )

  console.log(JSON.stringify(post, null, 2))
  await client.close()
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
