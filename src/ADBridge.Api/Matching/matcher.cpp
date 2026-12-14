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
    bool knownCountry;
    std::vector<std::string> reasons;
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

static Json findMatches(const Json& input) {
    const auto& request = input.at("request");
    const auto city = optionalString(request, "cityKey");
    const auto country = optionalString(request, "countryKey");
    const auto format = optionalString(request, "format");
    const auto budget = optionalNumber(request, "budgetKzt");
    const auto days = optionalNumber(request, "days");
    const auto limit = positiveInteger(input, "limit");
    const auto& placements = input.at("placements");
    if (!placements.is_array()) {
        throw std::invalid_argument("expected placements array");
    }

    std::vector<Match> matches;
    for (const auto& placement : placements) {
        const auto placementFormat = placement.at("format").get<std::string>();
        if ((city && placement.at("cityKey") != *city) || (format && placementFormat != *format)) {
            continue;
        }
        const bool blogger = placementFormat == "blogger";
        const auto knownCountry = country
            ? optionalString(placement, blogger ? "audienceCountryKey" : "countryKey") : std::nullopt;
        if (knownCountry && knownCountry != country) {
            continue;
        }

        Match match{placement.at("id").get<std::string>(), std::nullopt, knownCountry.has_value(), {}};
        if (city) match.reasons.emplace_back("same_city");
        if (format) match.reasons.emplace_back("same_format");
        if (country) {
            if (blogger) {
                match.reasons.emplace_back(knownCountry ? "audience_country_match" : "audience_country_unknown");
            } else {
                match.reasons.emplace_back(knownCountry ? "country_match" : "country_unknown");
            }
        }

        const auto price = optionalNumber(placement, "priceKzt");
        const auto unit = placement.at("priceUnit").get<std::string>();
        if (!price) {
            match.reasons.emplace_back("price_unknown");
        } else if (unit == "estimate") {
            match.reasons.emplace_back("price_estimate");
        } else if (unit == "perDay" && !days) {
            match.reasons.emplace_back("period_required");
        } else if (unit == "perDay" || unit == "total") {
            if (budget) {
                const auto multiplier = unit == "perDay" ? *days : 1;
                // Compare before multiplying so values that exceed the budget cannot overflow.
                if (*price > *budget / multiplier) continue;
                match.totalCost = *price * multiplier;
                match.reasons.emplace_back("within_budget");
            }
        } else {
            throw std::invalid_argument("unknown price unit");
        }
        matches.push_back(std::move(match));
    }

    std::sort(matches.begin(), matches.end(), [](const Match& left, const Match& right) {
        if (left.knownCountry != right.knownCountry) return left.knownCountry;
        if (left.totalCost.has_value() != right.totalCost.has_value()) {
            return left.totalCost.has_value();
        }
        if (left.totalCost != right.totalCost) return left.totalCost < right.totalCost;
        return left.id < right.id;
    });

    auto output = Json::array();
    for (const auto& match : matches) {
        if (output.size() >= static_cast<std::uint64_t>(limit)) break;
        output.push_back({{"id", match.id}, {"reasons", match.reasons}});
    }
    return {{"matches", output}};
}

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
