export const RTDB_RULES_CONSOLE_URL =
  'https://console.firebase.google.com/project/sanyatrust-e35aa/database/sanyatrust-e35aa-default-rtdb/rules';

export const RTDB_RULES_JSON = `{
  "rules": {
    ".read": false,
    ".write": false,
    "วันเดือนปี": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        ".write": "auth != null && auth.token.email_verified == true && auth.uid == $uid"
      }
    },
    "แบบร่าง": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        ".write": "auth != null && auth.token.email_verified == true && auth.uid == $uid"
      }
    },
    "ข้อมูลบุคคล": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        ".write": "auth != null && auth.token.email_verified == true && auth.uid == $uid"
      }
    },
    "สัญญาตามผู้ใช้": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        "$contractId": {
          ".write": "auth != null && auth.token.email_verified == true && (auth.uid == $uid || (root.child('สัญญา/' + $contractId + '/info/lenderId').val() == auth.uid && root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == $uid) || (root.child('สัญญา/' + $contractId + '/info/borrowerId').val() == auth.uid && root.child('สัญญา/' + $contractId + '/info/lenderId').val() == $uid))"
        }
      }
    },
    "สัญญา": {
      "$contractId": {
        ".read": "auth != null && auth.token.email_verified == true && (data.child('info/lenderId').val() == auth.uid || data.child('info/borrowerId').val() == auth.uid)",
        ".write": "auth != null && auth.token.email_verified == true && ((!data.exists() && newData.child('info/lenderId').val() == auth.uid && newData.child('info/annualInterestRate').val() <= 15) || (data.exists() && (data.child('info/lenderId').val() == auth.uid || data.child('info/borrowerId').val() == auth.uid)) || (data.exists() && data.child('info/borrowerId').val() == '' && data.child('info/activeInviteId').val() != '' && newData.child('info/borrowerId').val() == auth.uid && newData.child('info/lenderId').val() == data.child('info/lenderId').val() && newData.child('info/principalAmount').val() == data.child('info/principalAmount').val() && newData.child('info/annualInterestRate').val() == data.child('info/annualInterestRate').val()))"
      }
    },
    "คำขอกู้": {
      ".read": "auth != null && auth.token.email_verified == true",
      "$requestId": {
        ".write": "auth != null && auth.token.email_verified == true && ((!data.exists() && newData.child('borrowerUid').val() == auth.uid && newData.child('status').val() == 'pending_review' && (!newData.child('proposedInterestRate').exists() || newData.child('proposedInterestRate').val() <= 15)) || (data.exists() && data.child('borrowerUid').val() == auth.uid && newData.child('borrowerUid').val() == auth.uid && (data.child('status').val() == 'pending_review' || newData.child('status').val() == 'cancelled')) || (data.exists() && (data.child('status').val() == 'pending_review' || data.child('reviewedByUid').val() == auth.uid) && (newData.child('status').val() == 'approved' || newData.child('status').val() == 'rejected') && newData.child('reviewedByUid').val() == auth.uid && (!newData.child('approvedInterestRate').exists() || newData.child('approvedInterestRate').val() <= 15)))"
      }
    },
    "การแจ้งเตือน": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        "$notifId": {
          ".write": "auth != null && auth.token.email_verified == true && (auth.uid == $uid || (!data.exists() && newData.child('recipientUid').val() == $uid))"
        }
      }
    },
    "invites": {
      ".read": "auth != null && auth.token.email_verified == true",
      "$inviteId": {
        ".read": "auth != null && auth.token.email_verified == true",
        ".write": "auth != null && auth.token.email_verified == true && ((!data.exists() && newData.child('lenderId').val() == auth.uid) || (data.exists() && (data.child('lenderId').val() == auth.uid || (data.child('status').val() == 'active' && data.child('claimedByUid').val() == '' && newData.child('claimedByUid').val() == auth.uid))))"
      }
    },
    "pdpaRequests": {
      "$uid": {
        ".read": "auth != null && auth.token.email_verified == true && auth.uid == $uid",
        ".write": "auth != null && auth.token.email_verified == true && auth.uid == $uid"
      }
    }
  }
}`;
