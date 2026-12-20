// Алгоритм подбора ПМ7. Вход: JSON с request, placements и limit. Выход: matches с ID, кодами причин, уточнениями и занятостью. Обмен через stdin/stdout, без доступа к SQLite.
#include <algorithm>
#include <cstdint>
#include <iostream>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#include <nlohmann/json.hpp>

using Json = nlohmann::json;

struct Match {
    std::string id;
    std::optional<std::int64_t> totalCost;
    std::string availability;
    int confirmedMatches = 0;
    bool clearPrice = false;
    std::vector<std::string> reasons;
    std::vector<std::string> clarify;
};

static std::int64_t positiveInteger(const Json& object, const char* field) {
    const auto& value = object.at(field);
    if (!value.is_number_integer() ||
        (value.is_number_unsigned() && value.get<std::uint64_t>() > INT64_MAX)) {
        throw std::invalid_argument("expected integer");
    }
    const auto number = value.get<std::int64_t>();
    if (number <= 0) {
        throw std::invalid_argument("expected positive integer");
    }
    return number;
}

static std::optional<std::string> optionalString(const Json& object, const char* field) {
    const auto& value = object.at(field);
    return value.is_null() ? std::nullopt : std::optional{value.get<std::string>()};
}

static std::optional<std::int64_t> optionalNumber(const Json& object, const char* field) {
    return object.at(field).is_null() ? std::nullopt : std::optional{positiveInteger(object, field)};
}

struct DateInterval {
    std::int64_t startDay;
    std::int64_t endDay;
};

// Обе границы включительны: совпадающий крайний день считается пересечением.
static bool intervalsOverlap(const DateInterval& first, const DateInterval& second) {
    return first.startDay <= second.endDay && second.startDay <= first.endDay;
}

static std::optional<DateInterval> readRequestInterval(const Json& request) {
    if (!request.contains("startDay") || !request.contains("endDay")) return std::nullopt;
    const auto start = optionalNumber(request, "startDay");
    const auto end = optionalNumber(request, "endDay");
    if (!start || !end) return std::nullopt;
    if (*start > *end) throw std::invalid_argument("reversed request interval");
    return DateInterval{*start, *end};
}

// Неизвестные интервалы дают unknown, известный пустой список — no_overlap, пересечение — busy.
static const char* bookingStatus(const Json& placement, const std::optional<DateInterval>& request) {
    const auto bookings = placement.find("bookings");
    if (!request || bookings == placement.end() || bookings->is_null()) return "unknown";
    if (!bookings->is_array()) throw std::invalid_argument("expected bookings array");

    for (const auto& booking : *bookings) {
        const DateInterval interval{positiveInteger(booking, "startDay"), positiveInteger(booking, "endDay")};
        if (interval.startDay > interval.endDay) throw std::invalid_argument("reversed booking interval");
        if (intervalsOverlap(*request, interval)) return "busy";
    }
    return "no_overlap";
}

struct Criteria {
    std::optional<std::string> city;
    std::optional<std::string> country;
    std::optional<std::string> format;
    std::optional<std::int64_t> budget;
    std::optional<std::int64_t> days;
    std::optional<DateInterval> interval;
};

// Проверяем город, формат, страну и сопоставимость бюджета. Неизвестные параметры требуют уточнения.
static std::optional<Match> evaluatePlacement(const Json& placement, const Criteria& criteria) {
    const auto format = placement.at("format").get<std::string>();
    if ((criteria.city && placement.at("cityKey") != *criteria.city) ||
        (criteria.format && format != *criteria.format)) return std::nullopt;

    const bool blogger = format == "blogger";
    const auto country = criteria.country
        ? optionalString(placement, blogger ? "audienceCountryKey" : "countryKey") : std::nullopt;
    if (country && country != criteria.country) return std::nullopt;

    Match match;
    match.id = placement.at("id").get<std::string>();
    if (criteria.city) {
        match.reasons.emplace_back("same_city");
        ++match.confirmedMatches;
    }
    if (criteria.format) {
        match.reasons.emplace_back("same_format");
        ++match.confirmedMatches;
    }
    if (criteria.country) {
        match.reasons.emplace_back(blogger
            ? (country ? "audience_country_match" : "audience_country_unknown")
            : (country ? "country_match" : "country_unknown"));
        if (country) ++match.confirmedMatches;
        else match.clarify.emplace_back(blogger ? "audienceCountry" : "country");
    }

    const auto price = optionalNumber(placement, "priceKzt");
    const auto unit = placement.at("priceUnit").get<std::string>();
    if (unit != "estimate" && unit != "perDay" && unit != "total")
        throw std::invalid_argument("unknown price unit");
    if (!price || unit == "estimate") {
        match.reasons.emplace_back(price ? "price_estimate" : "price_unknown");
        match.clarify.emplace_back("price");
    } else if (unit == "perDay" && !criteria.days) {
        match.reasons.emplace_back("period_required");
        match.clarify.emplace_back("period");
    } else {
        match.clearPrice = true;
        if (criteria.budget) {
            const auto multiplier = unit == "perDay" ? *criteria.days : 1;
            // Compare before multiplying so values that exceed the budget cannot overflow.
            if (*price > *criteria.budget / multiplier) return std::nullopt;
            match.totalCost = *price * multiplier;
            match.reasons.emplace_back("within_budget");
            ++match.confirmedMatches;
        }
    }
    match.availability = bookingStatus(placement, criteria.interval);
    if (match.availability == "unknown") match.clarify.insert(match.clarify.begin(), "availability");
    return match;
}

// The same ordering can rank another set of evaluated placements without database access.
// Сортируем по подтверждённым совпадениям, ясности цены, стоимости и ID при равенстве.
static void rankMatches(std::vector<Match>& matches) {
    std::sort(matches.begin(), matches.end(), [](const Match& left, const Match& right) {
        if (left.confirmedMatches != right.confirmedMatches) return left.confirmedMatches > right.confirmedMatches;
        if (left.clearPrice != right.clearPrice) return left.clearPrice;
        if (left.totalCost.has_value() != right.totalCost.has_value()) return left.totalCost.has_value();
        if (left.totalCost != right.totalCost) return left.totalCost < right.totalCost;
        return left.id < right.id;
    });
}

// Разбираем критерии, фильтруем кандидатов, сортируем и ограничиваем количество результатов.
static Json findMatches(const Json& input) {
    const auto& request = input.at("request");
    const Criteria criteria {
        optionalString(request, "cityKey"), optionalString(request, "countryKey"),
        optionalString(request, "format"), optionalNumber(request, "budgetKzt"), optionalNumber(request, "days"),
        readRequestInterval(request)
    };
    const auto limit = positiveInteger(input, "limit");
    const auto& placements = input.at("placements");
    if (!placements.is_array()) throw std::invalid_argument("expected placements array");

    std::vector<Match> matches;
    for (const auto& placement : placements) {
        if (auto match = evaluatePlacement(placement, criteria)) matches.push_back(std::move(*match));
    }
    rankMatches(matches);

    auto output = Json::array();
    for (const auto& match : matches) {
        if (output.size() >= static_cast<std::uint64_t>(limit)) break;
        output.push_back({{"id", match.id}, {"reasons", match.reasons}, {"clarify", match.clarify},
                          {"availability", match.availability}});
    }
    return {{"matches", output}};
}

// Читаем один JSON из stdin, возвращаем JSON в stdout; при ошибке завершаемся с ненулевым кодом.
int main() {
    try {
        const auto input = Json::parse(std::cin);
        std::cout << findMatches(input).dump() << '\n';
        return 0;
    } catch (const std::exception&) {
        std::cerr << "Invalid matcher input.\n";
        return 1;
    }
}
