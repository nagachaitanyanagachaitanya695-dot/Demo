-- How many people opened the page, per day and country. Nothing about any one person.
CREATE TABLE visits (
  day     date    NOT NULL,
  country char(2) NOT NULL,
  views   bigint  NOT NULL DEFAULT 0,
  PRIMARY KEY (day, country)
);
