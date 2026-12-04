FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY HydraPg.sln ./
COPY src/HydraPg.Core/HydraPg.Core.csproj src/HydraPg.Core/
COPY src/HydraPg.Api/HydraPg.Api.csproj src/HydraPg.Api/
COPY tests/HydraPg.Tests/HydraPg.Tests.csproj tests/HydraPg.Tests/
RUN dotnet restore HydraPg.sln

COPY . .
RUN dotnet test HydraPg.sln -c Release --no-restore --nologo
RUN dotnet publish src/HydraPg.Api/HydraPg.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:8080
ENV DOTNET_EnableDiagnostics=0

COPY --from=build /app/publish ./
USER app
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -fsS http://localhost:8080/health || exit 1

ENTRYPOINT ["dotnet", "HydraPg.Api.dll"]
