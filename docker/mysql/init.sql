-- Runs once, when the MySQL volume is first created: a separate database for the test suite.
CREATE DATABASE IF NOT EXISTS propertylink_testing;
GRANT ALL PRIVILEGES ON propertylink_testing.* TO 'propertylink'@'%';
