let page = 1
let limit = 10

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]))
}

async function loadPosts() {
  const search = document.querySelector("#search").value.trim()
  const tags = document.querySelector("#tags").value.trim()
  const params = new URLSearchParams({ page, limit })
  if (search) params.set("search", search)
  if (tags) params.set("tags", tags)

  const response = await fetch(`/api/posts?${params}`)
  const data = await response.json()

  const container = document.querySelector("#posts")
  container.innerHTML = data.items.map((post) => `
    <article class="post-card" data-id="${post._id}">
      <h3>${escapeHtml(post.title)}</h3>
      <p>${escapeHtml(post.excerpt)}</p>
      <p><strong>${escapeHtml(post.author?.username)}</strong> · 👁 ${post.statistics?.views || 0} · ❤️ ${post.statistics?.likes || 0}</p>
      <p class="tags">${(post.tags || []).map((tag) => "#" + escapeHtml(tag)).join(" ")}</p>
    </article>
  `).join("")

  document.querySelector("#page").textContent = `Сторінка ${page}`
  document.querySelector("#prev").disabled = page <= 1
  document.querySelector("#next").disabled = page * limit >= data.total

  container.querySelectorAll(".post-card").forEach((card) => {
    card.addEventListener("click", () => openPost(card.dataset.id))
  })
}

async function openPost(id) {
  const response = await fetch(`/api/posts/${id}`)
  if (!response.ok) return

  const post = await response.json()
  const approvedComments = (post.comments || []).filter((comment) => comment.status === "approved")

  function renderCommentTree(comments, parentId = null) {
    return comments
      .filter((comment) => String(comment.parent_id || "") === String(parentId || ""))
      .map((comment) => `
        <div class="comment">
          <strong>${escapeHtml(comment.author?.username)}</strong>
          <p>${escapeHtml(comment.text)}</p>
          <button type="button" data-reply="${comment.comment_id}">Відповісти</button>
          ${renderCommentTree(comments, comment.comment_id)}
        </div>
      `).join("")
  }

  document.querySelector("#postDetails").innerHTML = `
    <h2>${escapeHtml(post.title)}</h2>
    <p><strong>Автор:</strong> ${escapeHtml(post.author?.username)}</p>
    <p><strong>Категорія:</strong> ${escapeHtml(post.category?.name)}</p>
    <p>${escapeHtml(post.content)}</p>
    <p>👁 ${post.statistics?.views || 0} · ❤️ ${post.statistics?.likes || 0} · 👎 ${post.statistics?.dislikes || 0}</p>
    <button type="button" data-rate="like">❤️ Лайк</button>
    <button type="button" data-rate="dislike">👎 Дизлайк</button>
    <button type="button" id="historyButton">Історія версій</button>
    <div id="history"></div>
    <h3>Коментарі</h3>
    <div id="comments">
      ${renderCommentTree(approvedComments)}
    </div>
    <form id="commentForm">
      <textarea name="text" placeholder="Новий коментар" required></textarea>
      <input type="hidden" name="parent_id" value="">
      <button type="submit">Надіслати коментар</button>
    </form>
  `

  document.querySelector("#postDetails").querySelectorAll("[data-reply]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelector("#commentForm [name='parent_id']").value = button.dataset.reply
      document.querySelector("#commentForm [name='text']").focus()
    })
  })

  document.querySelector("#commentForm").addEventListener("submit", async (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const firstAuthor = document.querySelector("#authorId").value
    if (!firstAuthor) return

    const response = await fetch(`/api/posts/${id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: form.get("text"),
        author_id: firstAuthor,
        parent_id: form.get("parent_id") || null
      })
    })
    if (response.ok) openPost(id)
  })

  document.querySelector("#postDetails").querySelectorAll("[data-rate]").forEach((button) => {
    button.addEventListener("click", async () => {
      await fetch(`/api/posts/${id}/rate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: button.dataset.rate })
      })

      document.querySelector("#historyButton").addEventListener("click", async () => {
        const response = await fetch(`/api/posts/${id}/history`)
        if (!response.ok) return
        const data = await response.json()
        document.querySelector("#history").innerHTML = `
          <h3>Історія версій</h3>
          ${data.history.map((item) => `
            <div class="comment">
              Версія ${item.version}
              <button type="button" data-rollback="${item.version}">Відновити</button>
            </div>
          `).join("") || "<p>Історія порожня</p>"}
        `
        document.querySelectorAll("[data-rollback]").forEach((button) => {
          button.addEventListener("click", async () => {
            await fetch(`/api/posts/${id}/rollback`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ version: Number(button.dataset.rollback) })
            })
            openPost(id)
          })
        })
      })
      openPost(id)
    })
  })

  document.querySelector("#postDialog").showModal()
}

async function loadOptions() {
  const [usersResponse, categoriesResponse] = await Promise.all([
    fetch("/api/users"),
    fetch("/api/categories")
  ])
  if (!usersResponse.ok || !categoriesResponse.ok) return

  const users = await usersResponse.json()
  const categories = await categoriesResponse.json()

  document.querySelector("#authorId").innerHTML = users
    .filter((user) => user.role === "author")
    .map((user) => `<option value="${user._id}">${escapeHtml(user.username)}</option>`)
    .join("")

  document.querySelector("#categoryId").innerHTML = categories
    .map((category) => `<option value="${category._id}">${escapeHtml(category.name)}</option>`)
    .join("")
}

async function loadStats() {
  const response = await fetch("/api/stats")
  if (!response.ok) return
  const data = await response.json()

  const max = Math.max(...data.categories.map((item) => item.count), 1)
  const bars = data.categories.map((item) => {
    const width = Math.max(8, 180 * item.count / max)
    return `
      <div style="margin:6px 0">
        <div style="font-size:12px">${escapeHtml(item._id)}: ${item.count}</div>
        <svg width="220" height="18" role="img" aria-label="${escapeHtml(item._id)}">
          <rect x="0" y="4" width="${width}" height="10" rx="4" fill="#2563eb"></rect>
        </svg>
      </div>
    `
  }).join("")

  document.querySelector("#stats").innerHTML = `
    <p><strong>Постів:</strong> ${data.summary.posts}</p>
    <p><strong>Коментарів:</strong> ${data.summary.comments}</p>
    <p><strong>Переглядів:</strong> ${data.summary.views}</p>
    <h3>Пости за категоріями</h3>
    ${bars}
  `
}

document.querySelector("#filters").addEventListener("submit", (event) => {
  event.preventDefault()
  page = 1
  loadPosts()
})

document.querySelector("#prev").addEventListener("click", () => {
  page -= 1
  loadPosts()
})

document.querySelector("#next").addEventListener("click", () => {
  page += 1
  loadPosts()
})

document.querySelector("#closeDialog").addEventListener("click", () => {
  document.querySelector("#postDialog").close()
})

document.querySelector("#postForm").addEventListener("submit", async (event) => {
  event.preventDefault()
  const status = document.querySelector("#formStatus")
  status.textContent = "Публікування..."
  const form = new FormData(event.currentTarget)
  const payload = {
    title: String(form.get("title") || "").trim(),
    content: String(form.get("content") || "").trim(),
    excerpt: String(form.get("excerpt") || "").trim(),
    author_id: form.get("author_id"),
    category_id: form.get("category_id"),
    tags: String(form.get("tags") || "").split(",").map((tag) => tag.trim()).filter(Boolean),
    latitude: form.get("latitude"),
    longitude: form.get("longitude")
  }

  const response = await fetch("/api/posts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  })

  if (!response.ok) {
    const error = await response.json()
    status.textContent = error.error || "Не вдалося створити пост"
    status.style.color = "#b91c1c"
    return
  }

  event.currentTarget.reset()
  status.style.color = "#166534"
  status.textContent = "Пост успішно опубліковано"
  page = 1
  await loadPosts()
  await loadStats()
})

loadOptions()
loadPosts()
loadStats()
