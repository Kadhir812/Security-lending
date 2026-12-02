package com.hexaware.custodian_service.service.lending;

import com.hexaware.custodian_service.exception.SetupException;
import com.hexaware.custodian_service.service.time.BusinessDates;
import java.time.Instant;
import java.time.LocalDate;

public final class ReservationReviewRules {
  private ReservationReviewRules() {}

  public static Instant reviewDeadline(LocalDate settlementDate) {
    return BusinessDates.startOfNextDate(settlementDate);
  }

  public static void requireNotOverdue(LocalDate settlementDate, Instant now) {
    if (!reviewDeadline(settlementDate).isAfter(now)) {
      throw SetupException.conflict("Reservation review deadline has passed");
    }
  }
}
