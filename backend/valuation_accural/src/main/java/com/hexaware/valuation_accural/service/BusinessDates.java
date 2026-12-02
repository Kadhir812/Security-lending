package com.hexaware.valuation_accural.service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;

/** Business-day cutoff shared by the fee and rebate calculation validators. */
public final class BusinessDates {
  private static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");

  private BusinessDates() {}

  public static LocalDate today(Clock clock) {
    return LocalDate.now(clock.withZone(ZONE));
  }

  public static java.time.Instant startOfDate(LocalDate date) {
    return date.atStartOfDay(ZONE).toInstant();
  }

  public static LocalDate from(java.time.Instant instant) {
    return instant.atZone(ZONE).toLocalDate();
  }

  public static java.time.Instant startOfNextDate(LocalDate date) {
    return date.plusDays(1).atStartOfDay(ZONE).toInstant();
  }
}
