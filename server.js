const express = require("express")
const { MongoClient, ObjectId } = require("mongodb")

const app = express()
const client = new MongoClient("mongodb://127.0.0.1:27017")
const cache = new Map()

app.use(express.json())
app.use(express.static("public"))

let db

function cacheResponse(key, value, ttl = 30000) {
  cache.set(key, { value, expires: Date.now() + ttl })
}

function readCache(key) {
  const entry = cache.get(key)
  if (entry && entry.expires > Date.now()) return entry.value
  cache.delete(key)
  return null
}

function isObjectId(value) {
  return ObjectId.isValid(value)
}

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
}

app.get("/api/users", async (req, res) => {
  try {
    const users = await db.collection("users").find(
      { role: "author" },
      { projection: { username: 1, role: 1 } }
    ).toArray()
    res.json(users)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get("/api/categories", async (req, res) => {
  try {
    const categories = await db.collection("categories")
      .find({}, { projection: { name: 1, slug: 1 } })
      .sort({ name: 1 })
      .toArray()
    res.json(categories)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get("/api/posts", async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10))
    const skip = (page - 1) * limit
    const match = { status: "published" }

    if (req.query.tags) {
      const tags = String(req.query.tags).split(",").map((tag) => tag.trim()).filter(Boolean)
      if (tags.length) match.tags = { $all: tags }
    }

    if (req.query.search) {
      match.$text = { $search: String(req.query.search) }
    }

    const pipeline = [
      { $match: match },
      { $sort: { published_at: -1, _id: -1 } },
      {
        $facet: {
          items: [
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                title: 1,
                slug: 1,
                excerpt: 1,
                author: 1,
                category: 1,
                tags: 1,
                featured_image: 1,
                statistics: 1,
                created_at: 1,
                published_at: 1,
                location: 1
              }
            }
          ],
          total: [{ $count: "count" }]
        }
      }
    ]

    const [result] = await db.collection("posts").aggregate(pipeline).toArray()
    res.json({
      items: result.items,
      page,
      limit,
      total: result.total[0]?.count || 0
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get("/api/posts/:id", async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ error: "Некоректний ID поста" })
    }

    const post = await db.collection("posts").findOneAndUpdate(
      { _id: new ObjectId(req.params.id), status: "published" },
      { $inc: { "statistics.views": 1 } },
      { returnDocument: "after" }
    )

    if (!post) return res.status(404).json({ error: "Пост не знайдено" })
    res.json(post)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post("/api/posts", async (req, res) => {
  try {
    const { title, content, excerpt, author_id, category_id, tags, latitude, longitude } = req.body

    if (!title || title.length < 3 || !content || content.length < 100) {
      return res.status(400).json({ error: "Назва або текст поста некоректні" })
    }
    if (!isObjectId(author_id) || !isObjectId(category_id)) {
      return res.status(400).json({ error: "Некоректний автор або категорія" })
    }

    const author = await db.collection("users").findOne({ _id: new ObjectId(author_id) })
    const category = await db.collection("categories").findOne({ _id: new ObjectId(category_id) })
    if (!author || !category) {
      return res.status(404).json({ error: "Автор або категорія не знайдені" })
    }

    const now = new Date()
    const post = {
      title,
      slug: `${slugify(title)}-${Date.now().toString().slice(-6)}`,
      content,
      excerpt: excerpt || content.slice(0, 180),
      author: {
        user_id: author._id,
        username: author.username,
        avatar_url: author.profile?.avatar_url || ""
      },
      category: {
        category_id: category._id,
        name: category.name
      },
      tags: Array.isArray(tags) ? [...new Set(tags.map((tag) => String(tag).trim()).filter(Boolean))] : [],
      status: "published",
      comments: [],
      statistics: { views: 0, likes: 0, dislikes: 0, comments_count: 0 },
      location: {
        type: "Point",
        coordinates: [
          Number(longitude) || 30.5238,
          Number(latitude) || 50.4501
        ]
      },
      created_at: now,
      updated_at: now,
      published_at: now
    }

    const result = await db.collection("posts").insertOne(post)
    cache.clear()
    res.status(201).json({ id: result.insertedId })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post("/api/posts/:id/rate", async (req, res) => {
  try {
    if (!isObjectId(req.params.id) || !["like", "dislike"].includes(req.body.value)) {
      return res.status(400).json({ error: "Некоректні дані рейтингу" })
    }

    const field = req.body.value === "like" ? "statistics.likes" : "statistics.dislikes"
    const post = await db.collection("posts").findOneAndUpdate(
      { _id: new ObjectId(req.params.id) },
      { $inc: { [field]: 1 } },
      { returnDocument: "after" }
    )
    if (!post) return res.status(404).json({ error: "Пост не знайдено" })
    res.json(post.statistics)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post("/api/posts/:id/comments", async (req, res) => {
  try {
    const { text, author_id, parent_id } = req.body
    if (!isObjectId(req.params.id) || !text || !isObjectId(author_id)) {
      return res.status(400).json({ error: "Некоректні дані коментаря" })
    }

    const author = await db.collection("users").findOne({ _id: new ObjectId(author_id) })
    if (!author) return res.status(404).json({ error: "Автор коментаря не знайдено" })

    const comment = {
      comment_id: new ObjectId(),
      author: { user_id: author._id, username: author.username },
      text,
      created_at: new Date(),
      status: "pending",
      parent_id: isObjectId(parent_id) ? new ObjectId(parent_id) : null,
      likes: 0
    }

    const post = await db.collection("posts").findOneAndUpdate(
      { _id: new ObjectId(req.params.id) },
      {
        $push: { comments: comment },
        $inc: { "statistics.comments_count": 1 }
      },
      { returnDocument: "after" }
    )
    if (!post) return res.status(404).json({ error: "Пост не знайдено" })

    await db.collection("notifications").insertOne({
      author_id: post.author.user_id,
      post_id: post._id,
      comment_id: comment.comment_id,
      type: "new_comment",
      read: false,
      created_at: new Date()
    })

    res.status(201).json(comment)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.patch("/api/comments/:postId/:commentId", async (req, res) => {
  try {
    if (!["approved", "rejected"].includes(req.body.status)) {
      return res.status(400).json({ error: "Некоректний статус" })
    }

    const result = await db.collection("posts").updateOne(
      {
        _id: new ObjectId(req.params.postId),
        "comments.comment_id": new ObjectId(req.params.commentId)
      },
      { $set: { "comments.$.status": req.body.status } }
    )
    if (!result.matchedCount) return res.status(404).json({ error: "Коментар не знайдено" })
    res.json({ status: req.body.status })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.put("/api/posts/:id", async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: "Некоректний ID поста" })
    const postId = new ObjectId(req.params.id)
    const post = await db.collection("posts").findOne({ _id: postId })
    if (!post) return res.status(404).json({ error: "Пост не знайдено" })

    await db.collection("post_history").insertOne({
      post_id: postId,
      version: (post.version || 1),
      snapshot: post,
      created_at: new Date()
    })

    const result = await db.collection("posts").findOneAndUpdate(
      { _id: postId },
      {
        $set: {
          title: req.body.title || post.title,
          content: req.body.content || post.content,
          excerpt: req.body.excerpt || post.excerpt,
          updated_at: new Date()
        },
        $inc: { version: 1 }
      },
      { returnDocument: "after" }
    )
    res.json(result)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get("/api/posts/:id/history", async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: "Некоректний ID поста" })
    const postId = new ObjectId(req.params.id)
    const post = await db.collection("posts").findOne({ _id: postId })
    if (!post) return res.status(404).json({ error: "Пост не знайдено" })

    const history = await db.collection("post_history")
      .find({ post_id: postId })
      .sort({ version: -1, created_at: -1 })
      .toArray()

    res.json({
      current_version: post.version || 1,
      history
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post("/api/posts/:id/rollback", async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ error: "Некоректний ID поста" })
    const postId = new ObjectId(req.params.id)
    const { version } = req.body

    const snapshot = await db.collection("post_history").findOne({
      post_id: postId,
      version: Number(version)
    })
    if (!snapshot) return res.status(404).json({ error: "Версію історії не знайдено" })

    const post = await db.collection("posts").findOne({ _id: postId })
    if (!post) return res.status(404).json({ error: "Пост не знайдено" })

    await db.collection("post_history").insertOne({
      post_id: postId,
      version: post.version || 1,
      snapshot: post,
      created_at: new Date()
    })

    const restored = {
      ...snapshot.snapshot,
      _id: postId,
      version: (post.version || 1) + 1,
      updated_at: new Date()
    }
    await db.collection("posts").replaceOne({ _id: postId }, restored)
    res.json(restored)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get("/api/posts/near/:longitude/:latitude", async (req, res) => {
  try {
    const longitude = Number(req.params.longitude)
    const latitude = Number(req.params.latitude)
    const maxDistance = Number(req.query.distance) || 50000

    const posts = await db.collection("posts").find({
      status: "published",
      location: {
        $near: {
          $geometry: { type: "Point", coordinates: [longitude, latitude] },
          $maxDistance: maxDistance
        }
      }
    }).limit(20).toArray()

    res.json(posts)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get("/api/stats", async (req, res) => {
  const key = "stats"
  const cached = readCache(key)
  if (cached) return res.json(cached)

  const [topAuthors, categories, comments] = await Promise.all([
    db.collection("posts").aggregate([
      { $match: { status: "published" } },
      { $group: { _id: "$author.user_id", username: { $first: "$author.username" }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]).toArray(),
    db.collection("posts").aggregate([
      { $match: { status: "published" } },
      { $group: { _id: "$category.name", count: { $sum: 1 }, views: { $sum: "$statistics.views" } } },
      { $sort: { count: -1 } }
    ]).toArray(),
    db.collection("posts").aggregate([
      { $match: { status: "published" } },
      { $group: { _id: null, posts: { $sum: 1 }, comments: { $sum: "$statistics.comments_count" }, views: { $sum: "$statistics.views" } } }
    ]).toArray()
  ])

  const result = { topAuthors, categories, summary: comments[0] || { posts: 0, comments: 0, views: 0 } }
  cacheResponse(key, result)
  res.json(result)
})

app.get("/api/notifications/:authorId", async (req, res) => {
  if (!isObjectId(req.params.authorId)) return res.status(400).json({ error: "Некоректний ID автора" })
  const notifications = await db.collection("notifications")
    .find({ author_id: new ObjectId(req.params.authorId) })
    .sort({ created_at: -1 })
    .limit(50)
    .toArray()
  res.json(notifications)
})

async function start() {
  await client.connect()
  db = client.db("blog_system")

  await db.collection("posts").createIndex({ location: "2dsphere" }).catch(() => {})

  app.listen(3000, () => {
    console.log("Сервер запущено: http://localhost:3000")
  })
}

start().catch((error) => {
  console.error(error)
  process.exit(1)
})
