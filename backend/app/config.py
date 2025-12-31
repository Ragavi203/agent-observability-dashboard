from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg2://app:app@localhost:5432/agent_obs"
    openai_api_key: str | None = None
    otel_exporter_otlp_endpoint: str | None = None

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        env_prefix = ""


settings = Settings()


