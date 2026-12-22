/** Short pieces of code to type, written for this page. Two or four spaces, never a tab. */

export const CODE_LANGS = { cpp: "C++", csharp: "C#", php: "PHP", js: "JavaScript", java: "Java", python: "Python" } as const;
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
  ],
};
