// Алгоритм очереди поддержки ПМ7. Вход: JSON с now (секунды Unix UTC) и tickets. Выход: items с рекомендациями, эффективными приоритетами и просрочками, stats со счётчиками и средними минутами.
#include <algorithm>
#include <array>
#include <cstdint>
#include <iostream>
#include <set>
#include <stdexcept>
#include <string>
#include <vector>
#include <nlohmann/json.hpp>

using json = nlohmann::json;
using seconds = std::int64_t;
constexpr std::array<const char*, 7> categories{"login", "access", "appeal", "technical", "deal", "platform", "other"};
constexpr std::array<const char*, 5> statuses{"new", "review", "waiting", "resolved", "closed"};
constexpr std::array<const char*, 4> priorities{"low", "normal", "high", "critical"};
// Пороги просрочки в секундах для низкого, обычного, высокого и критического приоритета.
constexpr std::array<seconds, 4> deadlines{172800, 86400, 43200, 14400};

template <typename Values>
int index_of(const Values& values, const std::string& value) {
    auto found = std::find(values.begin(), values.end(), value);
    if (found == values.end()) throw std::invalid_argument("unknown code");
    return static_cast<int>(found - values.begin());
}

bool needs_support(const std::string& status) { return status == "new" || status == "review"; }
// Категория определяет начальную срочность обращения.
int base_priority(const std::string& category) {
    if (category == "login" || category == "access" || category == "appeal" || category == "deal") return 2;
    return category == "other" ? 0 : 1;
}
// Каждые 24 часа ожидания рекомендуемый приоритет повышается до критического.
int recommend(const std::string& category, seconds waiting) {
    return std::min(3, base_priority(category) + static_cast<int>(std::min<seconds>(3, waiting / 86400)));
}
// Просрочкой считаем достижение срока для обращений, ожидающих ответа поддержки.
bool is_overdue(const std::string& status, seconds waiting, int priority) {
    return needs_support(status) && waiting >= deadlines.at(static_cast<std::size_t>(priority));
}

struct ranked_ticket {
    std::string id, status;
    seconds since;
    int recommended, effective;
    bool overdue;
};
int queue_group(const ranked_ticket& item) {
    return needs_support(item.status) ? 0 : item.status == "waiting" ? 1 : 2;
}
// Очередь сортируется по группе статуса, приоритету, просрочке, времени ожидания и ID.
bool more_urgent(const ranked_ticket& a, const ranked_ticket& b) {
    if (queue_group(a) != queue_group(b)) return queue_group(a) < queue_group(b);
    if (a.effective != b.effective) return a.effective > b.effective;
    if (a.overdue != b.overdue) return a.overdue;
    if (a.since != b.since) return a.since < b.since;
    return a.id < b.id;
}

seconds read_time(const json& value, seconds lower, seconds upper) {
    if (!value.is_number_integer()) throw std::invalid_argument("invalid timestamp");
    auto number = value.get<seconds>();
    if (number < lower || number > upper) throw std::invalid_argument("timestamp out of range");
    return number;
}
struct average {
    double sum = 0;
    int count = 0;
    void add(seconds value) { sum += static_cast<double>(value); ++count; }
    json minutes() const { return count == 0 ? json(nullptr) : json(sum / count / 60.0); }
};

// Проверяем входные поля, вычисляем приоритет с учётом ручного значения и собираем статистику.
json analyze(const json& input) {
    const auto now = read_time(input.at("now"), 0, 4102444800LL); // 2100-01-01
    const auto& tickets = input.at("tickets");
    if (!tickets.is_array() || tickets.size() > 20000) throw std::invalid_argument("invalid ticket array");
    json by_category = json::object(), by_status = json::object();
    for (auto code : categories) by_category[code] = 0;
    for (auto code : statuses) by_status[code] = 0;
    std::set<std::string> ids;
    std::vector<ranked_ticket> ranked;
    average response, resolution;
    int overdue_count = 0;
    for (const auto& ticket : tickets) {
        const auto id = ticket.at("id").get<std::string>();
        const auto category = ticket.at("category").get<std::string>();
        const auto status = ticket.at("status").get<std::string>();
        if (id.empty() || id.size() > 80 || !ids.insert(id).second) throw std::invalid_argument("invalid or duplicate id");
        index_of(categories, category);
        index_of(statuses, status);
        const auto created = read_time(ticket.at("createdAt"), 0, now);
        const auto waiting_since = read_time(ticket.at("waitingSince"), created, now);
        const auto waiting = needs_support(status) ? now - waiting_since : 0;
        const int recommended = recommend(category, waiting);
        const auto& manual = ticket.at("priorityOverride");
        const int effective = manual.is_null() ? recommended : index_of(priorities, manual.get<std::string>());
        const bool overdue = is_overdue(status, waiting, effective);
        if (overdue) ++overdue_count;
        const auto& first = ticket.at("firstResponseAt");
        const auto& resolved = ticket.at("resolvedAt");
        if (!first.is_null()) response.add(read_time(first, created, now) - created);
        if (!resolved.is_null()) resolution.add(read_time(resolved, created, now) - created);
        by_category[category] = by_category[category].get<int>() + 1;
        by_status[status] = by_status[status].get<int>() + 1;
        ranked.push_back({id, status, waiting_since, recommended, effective, overdue});
    }
    // После обхода формируем стабильную очередь и итоговый JSON.
    std::sort(ranked.begin(), ranked.end(), more_urgent);
    json items = json::array();
    for (const auto& item : ranked) items.push_back({{"id", item.id}, {"recommendedPriority", priorities[item.recommended]},
        {"effectivePriority", priorities[item.effective]}, {"overdue", item.overdue}});
    return {{"items", items}, {"stats", {{"categoryCounts", by_category}, {"statusCounts", by_status},
        {"overdueCount", overdue_count}, {"averageResponseMinutes", response.minutes()}, {"averageResolutionMinutes", resolution.minutes()}}}};
}

// Принимаем JSON через stdin с ограничением размера; stdout используется только для корректного результата.
int main() {
    try {
        std::string input;
        std::array<char, 4096> buffer{};
        while (std::cin.read(buffer.data(), buffer.size()) || std::cin.gcount() > 0) {
            input.append(buffer.data(), static_cast<std::size_t>(std::cin.gcount()));
            if (input.size() > 8 * 1024 * 1024) throw std::invalid_argument("input too large");
        }
        std::cout << analyze(json::parse(input)).dump() << '\n';
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "Invalid support input: " << error.what() << '\n';
        return 1;
    }
}
