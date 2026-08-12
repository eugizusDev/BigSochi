# GraphHopper routing engine (self-hosted, elevation-aware) for Greater Sochi.
FROM eclipse-temurin:21-jre

ARG GH_VERSION=10.0
ENV GH_VERSION=${GH_VERSION}
WORKDIR /gh

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Runnable GraphHopper web jar from Maven Central (pin GH_VERSION to a real release).
ADD https://repo1.maven.org/maven2/com/graphhopper/graphhopper-web/${GH_VERSION}/graphhopper-web-${GH_VERSION}.jar /gh/graphhopper-web.jar

COPY config.yml /gh/config.yml
COPY entrypoint.sh /gh/entrypoint.sh
RUN chmod +x /gh/entrypoint.sh

VOLUME ["/gh/data", "/gh/graph-cache"]
EXPOSE 8989

ENTRYPOINT ["/gh/entrypoint.sh"]
