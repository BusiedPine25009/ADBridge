FROM mcr.microsoft.com/dotnet/sdk:10.0 AS matcher-build
RUN apt-get update && apt-get install -y --no-install-recommends g++ nlohmann-json3-dev && rm -rf /var/lib/apt/lists/*
COPY Matching/PlacementMatching.cpp /src/PlacementMatching.cpp
RUN g++ -std=c++17 -O2 -Wall -Wextra -Wpedantic -o /adbridge-matcher /src/PlacementMatching.cpp
COPY Support/SupportQueueAlgorithm.cpp /src/SupportQueueAlgorithm.cpp
RUN g++ -std=c++17 -O2 -Wall -Wextra -Wpedantic -o /adbridge-support /src/SupportQueueAlgorithm.cpp

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY ADBridge.Api.csproj ./
RUN dotnet restore ADBridge.Api.csproj
COPY . ./
RUN dotnet publish ADBridge.Api.csproj -c Release -o /out --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0.16
WORKDIR /app
COPY --from=build /out ./
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/* && mkdir -p /data && chown app:app /data
COPY --from=matcher-build /adbridge-matcher /app/adbridge-matcher
COPY --from=matcher-build /adbridge-support /app/adbridge-support
USER app
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "ADBridge.Api.dll"]
