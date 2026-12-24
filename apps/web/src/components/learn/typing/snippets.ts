/** Short pieces of code to type, written for this page. Two or four spaces, never a tab. */

export const CODE_LANGS = { cpp: "C++", csharp: "C#", php: "PHP", js: "JavaScript", ts: "TypeScript", java: "Java", python: "Python", sql: "SQL", bash: "Bash", html: "HTML", css: "CSS" } as const;
export type CodeLang = keyof typeof CODE_LANGS;

export const SNIPPETS: Record<CodeLang, string[]> = {
  cpp: [
    `int sum(const std::vector<int>& values) {
    int total = 0;
    for (int v : values) {
        total += v;
    }
    return total;
}`,
    `struct Node {
    int value;
    std::unique_ptr<Node> next;
};`,
    `template <typename T>
T clamp(T x, T low, T high) {
    if (x < low) return low;
    return x > high ? high : x;
}`,
    `std::map<std::string, int> count;
for (const auto& word : words) {
    count[word]++;
}
std::cout << count["the"] << "\\n";`,
    `class Timer {
public:
    Timer() : start_(Clock::now()) {}
    double seconds() const {
        return std::chrono::duration<double>(Clock::now() - start_).count();
    }

private:
    using Clock = std::chrono::steady_clock;
    Clock::time_point start_;
};`,
    `std::sort(items.begin(), items.end(), [](const Item& a, const Item& b) {
    return a.price != b.price ? a.price < b.price : a.name < b.name;
});`,
  ],
  csharp: [
    `public record Player(string Name, int Score);

var best = players
    .Where(p => p.Score > 100)
    .OrderByDescending(p => p.Score)
    .FirstOrDefault();`,
    `public int Total { get; private set; }

public void Add(int amount)
{
    if (amount <= 0) throw new ArgumentException();
    Total += amount;
}`,
    `await using var stream = File.OpenRead(path);
using var reader = new StreamReader(stream);
while (await reader.ReadLineAsync() is { } line)
{
    Console.WriteLine(line);
}`,
    `foreach (var (key, value) in settings)
{
    logger.Log($"{key} = {value}");
}`,
    `[HttpGet("{id:int}")]
public async Task<ActionResult<Order>> Get(int id)
{
    var order = await db.Orders.FindAsync(id);
    return order is null ? NotFound() : Ok(order);
}`,
    `string Describe(Shape shape) => shape switch
{
    Circle { Radius: > 10 } => "large circle",
    Circle c => $"circle of {c.Radius}",
    Square s => $"square of {s.Side}",
    _ => "unknown",
};`,
  ],
  php: [
    `function slug(string $title): string
{
    $clean = strtolower(trim($title));
    return preg_replace('/[^a-z0-9]+/', '-', $clean);
}`,
    `$stmt = $pdo->prepare('SELECT * FROM users WHERE id = ?');
$stmt->execute([$id]);
$user = $stmt->fetch();`,
    `final class Cart
{
    private array $items = [];

    public function add(string $sku, int $qty = 1): void
    {
        $this->items[$sku] = ($this->items[$sku] ?? 0) + $qty;
    }
}`,
    `foreach ($rows as $i => $row) {
    if ($row['active'] !== true) {
        continue;
    }
    echo $i . ': ' . $row['name'];
}`,
    `#[Route('/articles/{id}', methods: ['GET'])]
public function show(Article $article): Response
{
    return $this->render('article/show.html.twig', [
        'article' => $article,
    ]);
}`,
    `$names = array_map(
    fn (User $u): string => ucfirst($u->name),
    array_filter($users, fn (User $u) => $u->age >= 18),
);`,
  ],
  js: [
    `const debounce = (fn, ms) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
};`,
    `async function load(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}`,
    `const byId = items.reduce((map, item) => {
  map[item.id] = { ...item, seen: false };
  return map;
}, {});`,
    `button.addEventListener("click", (e) => {
  e.preventDefault();
  list.classList.toggle("open");
});`,
    `export function groupBy(list, key) {
  const groups = new Map();
  for (const item of list) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(item);
  }
  return groups;
}`,
    `const { name, address: { city = "?" } = {}, ...rest } = user;
console.log(\`\${name} (\${city})\`, Object.keys(rest).length);`,
  ],
  java: [
    `public static int fibonacci(int n) {
    int a = 0, b = 1;
    for (int i = 0; i < n; i++) {
        int next = a + b;
        a = b;
        b = next;
    }
    return a;
}`,
    `List<String> names = users.stream()
    .filter(u -> u.getAge() >= 18)
    .map(User::getName)
    .toList();`,
    `@Override
public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof Point p)) return false;
    return x == p.x && y == p.y;
}`,
    `try (var in = Files.newBufferedReader(path)) {
    return in.readLine();
} catch (IOException e) {
    throw new UncheckedIOException(e);
}`,
    `public record Range(int low, int high) {
    public Range {
        if (low > high) {
            throw new IllegalArgumentException("low > high");
        }
    }

    public boolean contains(int x) {
        return low <= x && x <= high;
    }
}`,
    `Map<String, Integer> count = new HashMap<>();
for (String word : text.split("\\\\s+")) {
    count.merge(word.toLowerCase(), 1, Integer::sum);
}`,
  ],
  python: [
    `def is_prime(n):
    if n < 2:
        return False
    for i in range(2, int(n ** 0.5) + 1):
        if n % i == 0:
            return False
    return True`,
    `with open("data.csv") as f:
    rows = [line.strip().split(",") for line in f]
print(len(rows), "rows")`,
    `@dataclass
class Task:
    title: str
    done: bool = False

    def toggle(self):
        self.done = not self.done`,
    `counts = {}
for word in text.lower().split():
    counts[word] = counts.get(word, 0) + 1
top = sorted(counts, key=counts.get)[-10:]`,
    `def bisect(values, x):
    low, high = 0, len(values)
    while low < high:
        mid = (low + high) // 2
        if values[mid] < x:
            low = mid + 1
        else:
            high = mid
    return low`,
    `async def fetch_all(urls):
    async with ClientSession() as session:
        tasks = [get(session, url) for url in urls]
        return await asyncio.gather(*tasks)`,
    `squares = {n: n ** 2 for n in range(10) if n % 2 == 0}
for n, square in squares.items():
    print(f"{n:>3} -> {square}")`,
  ],
  ts: [
    `type Result<T> = { ok: true; value: T } | { ok: false; error: string };

function parse(text: string): Result<number> {
  const n = Number(text);
  return Number.isNaN(n) ? { ok: false, error: "not a number" } : { ok: true, value: n };
}`,
    `interface User {
  readonly id: number;
  name: string;
  email?: string;
}

const pick = <T, K extends keyof T>(o: T, keys: K[]): Pick<T, K> =>
  Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>;`,
    `export class Store<T> {
  private listeners = new Set<(value: T) => void>();
  constructor(private value: T) {}

  set(next: T): void {
    this.value = next;
    this.listeners.forEach((f) => f(next));
  }
}`,
    `export function Counter({ start = 0 }: { start?: number }) {
  const [n, setN] = useState(start);
  return <button onClick={() => setN((x) => x + 1)}>{n}</button>;
}`,
  ],
  sql: [
    `SELECT c.name, COUNT(*) AS orders, SUM(o.total) AS spent
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE o.created_at >= '2026-01-01'
GROUP BY c.id
HAVING SUM(o.total) > 100
ORDER BY spent DESC
LIMIT 10;`,
    `CREATE TABLE books (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  author_id INTEGER REFERENCES authors(id),
  price NUMERIC(8, 2) CHECK (price >= 0)
);`,
    `WITH ranked AS (
  SELECT name, score, ROW_NUMBER() OVER (ORDER BY score DESC) AS place
  FROM players
)
SELECT * FROM ranked WHERE place <= 3;`,
    `UPDATE products
SET stock = stock - 1
WHERE id = 42 AND stock > 0;`,
  ],
  bash: [
    `#!/usr/bin/env bash
set -euo pipefail

for file in *.log; do
  gzip -9 "$file"
  echo "done: $file"
done`,
    `find . -name "*.ts" -not -path "*/node_modules/*" | xargs wc -l | sort -n | tail -5`,
    `git switch -c fix/login
git add -p
git commit -m "fix: keep the session open"
git push -u origin HEAD`,
    `if [[ $# -lt 1 ]]; then
  echo "usage: $0 <name>" >&2
  exit 1
fi
name="\${1:-world}"
printf 'hello %s\\n' "$name"`,
    `docker compose ps --format json | jq -r '.[] | "\\(.Name) \\(.State)"'`,
    `grep -rn --include="*.py" "TODO" src/ | cut -d: -f1 | uniq -c`,
  ],
  html: [
    `<ul class="menu">
  <li><a href="/" aria-current="page">Home</a></li>
  <li><a href="/about">About</a></li>
</ul>`,
    `<form action="/search" method="get">
  <label for="q">Search</label>
  <input id="q" name="q" type="search" required>
  <button type="submit">Go</button>
</form>`,
    `<article class="card">
  <img src="/cover.webp" alt="A red moon over the sea" loading="lazy">
  <h2><a href="/posts/12">The long night</a></h2>
  <time datetime="2026-10-31">31 October</time>
</article>`,
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Hello</title>
  </head>
</html>`,
  ],
  css: [
    `.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: 1.5rem;
}`,
    `@media (prefers-reduced-motion: reduce) {
  * {
    animation: none !important;
    transition: none !important;
  }
}`,
    `.button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--red) 85%, white);
  transform: translateY(-1px);
}`,
    `:root {
  --ink: #0e0e10;
  --size: clamp(1rem, 0.9rem + 0.5vw, 1.25rem);
}`,
  ],
};
