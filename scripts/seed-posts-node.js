const { MongoClient, ObjectId } = require("mongodb")

async function main() {
  const client = new MongoClient("mongodb://127.0.0.1:27017")

  await client.connect()

  const db = client.db("blog_system")
  const users = await db.collection("users").find().toArray()
  const authors = users.filter((user) => user.role === "author")
  const categories = await db.collection("categories").find().toArray()

  if (authors.length === 0 || categories.length === 0 || users.length === 0) {
    throw new Error("Потрібні користувачі, автори та категорії")
  }

  await db.collection("posts").deleteMany({})

  const tags = [
    "javascript",
    "python",
    "mongodb",
    "react",
    "nodejs",
    "docker",
    "kubernetes",
    "aws",
    "typescript",
    "vue"
  ]

  const posts = []

  for (let i = 1; i <= 50; i++) {
    const author = authors[(i - 1) % authors.length]
    const category = categories[(i - 1) % categories.length]
    const createdAt = new Date(
      Date.now() - Math.floor(Math.random() * 180) * 86400000
    )
    const comments = []

    for (let j = 1; j <= 5; j++) {
      const commentAuthor = users[(i + j - 2) % users.length]

      comments.push({
        comment_id: new ObjectId(),
        author: {
          user_id: commentAuthor._id,
          username: commentAuthor.username
        },
        text: `Коментар ${j} до статті ${i}. Корисний приклад із практики програмування.`,
        created_at: new Date(createdAt.getTime() + j * 86400000),
        status: "approved",
        parent_id: null,
        likes: Math.floor(Math.random() * 20)
      })
    }

    posts.push({
      title: `Стаття ${i}: сучасні технології програмування`,
      slug: `article-${i}-programming-topic`,
      content: `Це повний текст статті ${i}. У статті розглядаються принципи сучасної розробки програмного забезпечення, архітектура застосунків, документи MongoDB, індексація та практичні підходи до побудови надійного вебзастосунку.`,
      excerpt: `Короткий огляд теми статті ${i}`,
      author: {
        user_id: author._id,
        username: author.username,
        avatar_url: author.profile.avatar_url
      },
      category: {
        category_id: category._id,
        name: category.name
      },
      tags: [
        tags[(i - 1) % tags.length],
        tags[i % tags.length]
      ],
      featured_image: `https://picsum.photos/800/400?random=${i}`,
      status: "published",
      comments,
      statistics: {
        views: Math.floor(Math.random() * 1000),
        likes: Math.floor(Math.random() * 100),
        dislikes: Math.floor(Math.random() * 10),
        comments_count: comments.length
      },
      location: {
        type: "Point",
        coordinates: [30.5238 + i * 0.001, 50.4501 + i * 0.001]
      },
      created_at: createdAt,
      updated_at: createdAt,
      published_at: createdAt
    })
  }

  const result = await db.collection("posts").insertMany(posts)
  console.log(`Підготовлено постів: ${posts.length}`)
  console.log(`Вставлено постів: ${result.insertedCount}`)

  await client.close()
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
