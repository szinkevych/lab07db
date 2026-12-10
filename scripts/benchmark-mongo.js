const { MongoClient } = require("mongodb")

function measure(fn, repeats = 100) {
  const samples = []
  let result

  for (let i = 0; i < repeats; i++) {
    const start = process.hrtime.bigint()
    result = fn()
    if (result && typeof result.then === "function") {
      return { async: true, fn, repeats }
    }
    samples.push(Number(process.hrtime.bigint() - start) / 1e6)
  }

  samples.sort((a, b) => a - b)
  const average = samples.reduce((sum, value) => sum + value, 0) / samples.length
  const p95 = samples[Math.floor(samples.length * 0.95)]
  return { average, p95 }
}

async function measureAsync(fn, repeats = 100) {
  const samples = []

  for (let i = 0; i < repeats; i++) {
    const start = process.hrtime.bigint()
    await fn()
    samples.push(Number(process.hrtime.bigint() - start) / 1e6)
  }

  samples.sort((a, b) => a - b)
  return {
    average: samples.reduce((sum, value) => sum + value, 0) / samples.length,
    p95: samples[Math.floor(samples.length * 0.95)]
  }
}

async function main() {
  const client = new MongoClient("mongodb://127.0.0.1:27017")
  await client.connect()
  const db = client.db("blog_system")
  const posts = db.collection("posts")

  const tests = [
    {
      name: "Читання поста з коментарями",
      fn: () => posts.findOne({ status: "published" })
    },
    {
      name: "Стрічка 20 останніх постів",
      fn: () => posts.find({ status: "published" }).sort({ published_at: -1 }).limit(20).toArray()
    },
    {
      name: "Статистика коментарів",
      fn: () => posts.aggregate([
        { $match: { status: "published" } },
        { $group: { _id: null, posts: { $sum: 1 }, comments: { $sum: "$statistics.comments_count" } } }
      ]).toArray()
    }
  ]

  const results = []
  for (const test of tests) {
    results.push({
      operation: test.name,
      ...(await measureAsync(test.fn, 50))
    })
  }

  console.log(JSON.stringify(results, null, 2))
  await client.close()
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
