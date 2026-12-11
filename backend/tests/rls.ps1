$ErrorActionPreference = "Stop"

$baseUrl = $env:SUPABASE_URL
$anonKey = $env:SUPABASE_ANON_KEY
$serviceKey = $env:SUPABASE_SERVICE_ROLE_KEY
if ([string]::IsNullOrWhiteSpace($baseUrl) -or [string]::IsNullOrWhiteSpace($anonKey) -or [string]::IsNullOrWhiteSpace($serviceKey)) {
  throw "Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY."
}

$target = [Uri]$baseUrl
$isLoopback = $target.Host -in @("127.0.0.1", "localhost", "::1")
if ($isLoopback) {
  if ($env:RLS_TEST_ALLOW_LOCAL -ne "true") { throw "Local RLS tests require RLS_TEST_ALLOW_LOCAL=true." }
} else {
  $allowedRef = $env:RLS_TEST_ALLOWED_PROJECT_REF
  if ([string]::IsNullOrWhiteSpace($allowedRef) -or $target.Scheme -ne "https" -or $target.Host -ne "$allowedRef.supabase.co") {
    throw "Refusing RLS tests: set RLS_TEST_ALLOWED_PROJECT_REF to the verified isolated staging/test project ref and use its HTTPS Supabase URL."
  }
}

$functionOrigin = $env:RLS_TEST_APP_ORIGIN
if (-not $functionOrigin -and $isLoopback) { $functionOrigin = 'http://localhost:5173' }
if (-not $functionOrigin) { throw 'Set RLS_TEST_APP_ORIGIN to an allowed frontend origin.' }

$run = [guid]::NewGuid().ToString("N")
$users = @{}
$failures = 0

function Call-Api($method, $path, $token, $body, $schema = "app") {
  $headers = @{ apikey = $anonKey; Authorization = "Bearer $token" }
  if ($token) { $headers[("Author" + "ization")] = ("Bear" + "er " + $token) }
  else { $headers.Remove("Authorization") }
  if ($path.StartsWith("/functions/v1/")) { $headers["Origin"] = $functionOrigin }
  if ($schema) {
    $headers["Accept-Profile"] = $schema
    $headers["Content-Profile"] = $schema
  }
  if ($null -ne $body) { $headers["Content-Type"] = "application/json" }
  try {
    $params = @{ Method = $method; Uri = "$baseUrl$path"; Headers = $headers; ErrorAction = "Stop"; UseBasicParsing = $true }
    if ($body) { $params.Body = ($body | ConvertTo-Json -Depth 10) }
    $response = Invoke-WebRequest @params
    return [pscustomobject]@{ Status = [int]$response.StatusCode; Data = $(if ($response.Content) { $response.Content | ConvertFrom-Json } else { $null }) }
  } catch {
    $status = 0
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    $errorData = $null
    if ($_.Exception.Response) {
      $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
      $errorContent = $reader.ReadToEnd()
      if ($errorContent) { $errorData = $errorContent | ConvertFrom-Json }
    }
    $errorMessage = $_.ErrorDetails.Message
    if ([string]::IsNullOrWhiteSpace($errorMessage)) { $errorMessage = $_.Exception.Message }
    return [pscustomobject]@{ Status = $status; Data = $errorData; Error = $errorMessage }
  }
}

function Check($name, $condition) {
  if ($condition) { Write-Output "PASS $name" }
  else { Write-Output "FAIL $name"; $script:failures++ }
}

function Create-AdminUser($email, $password) {
  $headers = @{ apikey = $anonKey; Authorization = "Bearer $serviceKey"; "Content-Type" = "application/json" }
  $headers[("Author" + "ization")] = ("Bear" + "er " + $serviceKey)
  $body = @{
    email = $email
    password = $password
    email_confirm = $true
    user_metadata = @{
      display_name = $email.Split('@')[0]
      privacy_policy_accepted = $true
      terms_accepted = $true
      policy_version = "v1"
    }
  } | ConvertTo-Json -Depth 5
  return Invoke-RestMethod -Method Post -Uri "$baseUrl/auth/v1/admin/users" -Headers $headers -Body $body
}

function Login($email, $password) {
  $headers = @{ apikey = $anonKey; "Content-Type" = "application/json" }
  $body = @{ email = $email; password = $password } | ConvertTo-Json
  return (Invoke-RestMethod -Method Post -Uri "$baseUrl/auth/v1/token?grant_type=password" -Headers $headers -Body $body).access_token
}

function Delete-User($id) {
  $headers = @{ apikey = $anonKey; Authorization = "Bearer $serviceKey" }
  $headers[("Author" + "ization")] = ("Bear" + "er " + $serviceKey)
  Invoke-RestMethod -Method Delete -Uri "$baseUrl/auth/v1/admin/users/$id" -Headers $headers | Out-Null
}

function Storage-Call($method, $path, $token, $file, $contentType) {
  $headers = @{ apikey = $anonKey; Authorization = "Bearer $token"; "Content-Type" = $contentType }
  try {
    if ($token) { $headers[("Author" + "ization")] = ("Bear" + "er " + $token) }
    else { $headers.Remove("Authorization") }
    $params = @{ Method = $method; Uri = "$baseUrl/storage/v1/object/$path"; Headers = $headers; ErrorAction = "Stop"; UseBasicParsing = $true }
    if ($file) { $params.InFile = $file }
    $response = Invoke-WebRequest @params
    return [int]$response.StatusCode
  } catch {
    if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
    return 0
  }
}

$password = "RlsTest@12345"
try {
  foreach ($name in @("userA", "userB", "userC", "staff", "admin")) {
    $email = "rls-test-$name-$run@example.com"
    $user = Create-AdminUser $email $password
    $userId = $user.id
    if (-not $userId -and $user.user) { $userId = $user.user.id }
    $users[$name] = [pscustomobject]@{ Id = $userId; Email = $email; Token = (Login $email $password) }
  }

  $staffHeaders = @{ apikey = $anonKey; Authorization = "Bearer $serviceKey"; "Content-Type" = "application/json"; "Content-Profile" = "app"; "Accept-Profile" = "app" }
  foreach ($role in @(@("staff", "moderator"), @("admin", "admin"))) {
    $staffHeaders[("Author" + "ization")] = ("Bear" + "er " + $serviceKey)
    $row = @{ user_id = $users[$role[0]].Id; role = $role[1] } | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri "$baseUrl/rest/v1/user_roles" -Headers $staffHeaders -Body $row | Out-Null
  }

  $managedEmail = "rls-test-managed-$run@example.com"
  $createdAccount = @{ email = $managedEmail; password = $password; display_name = "Managed Test Member"; gender = "male" }
  $created = Call-Api "POST" "/functions/v1/admin-create-user" $users["admin"].Token $createdAccount $null
  if ($created.Status -ne 200 -or $created.Data.profile_saved -ne $true) {
    Write-Output "INFO admin create status=$($created.Status) response=$($created.Data.error) detail=$($created.Error)"
  }
  Check "administrator can create a confirmed account with a profile" ($created.Status -eq 200 -and $created.Data.profile_saved -eq $true)
  if ($created.Data.user_id) {
    $users["managed"] = [pscustomobject]@{ Id = $created.Data.user_id; Email = $managedEmail; Token = (Login $managedEmail $password) }
    $change = @{ user_id = $created.Data.user_id; password = "RlsManagedNew@12345" }
    $memberChange = Call-Api "PUT" "/auth/v1/user" $users["managed"].Token @{ password = $change.password } $null
    Check "member cannot change their password through Auth" ($memberChange.Status -eq 500)
    Check "original password still works after the blocked update" ([bool](Login $managedEmail $password))
    Check "member cannot invoke admin-set-password" ((Call-Api "POST" "/functions/v1/admin-set-password" $users["managed"].Token $change $null).Status -eq 403)
    $forbiddenCreate = $createdAccount.Clone()
    $forbiddenCreate.email = "rls-test-forbidden-$run@example.com"
    $forbidden = Call-Api "POST" "/functions/v1/admin-create-user" $users["managed"].Token $forbiddenCreate $null
    Check "member cannot invoke admin-create-user" ($forbidden.Status -eq 403)
    if ($forbidden.Data.user_id) { $users["forbidden"] = [pscustomobject]@{ Id = $forbidden.Data.user_id } }
    $adminChange = Call-Api "POST" "/functions/v1/admin-set-password" $users["admin"].Token $change $null
    Check "administrator can change a member password" ($adminChange.Status -eq 200 -and $adminChange.Data.ok -eq $true)
    $newLogin = Call-Api "POST" "/auth/v1/token?grant_type=password" $null @{ email = $managedEmail; password = $change.password } $null
    Check "new admin-set password works" ($newLogin.Status -eq 200 -and [bool]$newLogin.Data.access_token)
    if ($newLogin.Data.access_token) { $users["managed"].Token = $newLogin.Data.access_token }
  }

  foreach ($name in @("userA", "userB", "userC")) {
    $contact = @{ user_id = $users[$name].Id; phone = "+91987654$((Get-Random -Minimum 1000 -Maximum 9999))"; email = $users[$name].Email; whatsapp = "+91987654$((Get-Random -Minimum 1000 -Maximum 9999))" }
    $response = Call-Api "POST" "/rest/v1/user_contact_details" $serviceKey $contact
    Check "contact fixture $name" ($response.Status -eq 201 -or $response.Status -eq 200)
  }
  $privateContact = Call-Api "GET" "/rest/v1/user_contact_details?user_id=eq.$($users['userB'].Id)&select=email,phone" $users["userA"].Token $null
  Check "client cannot read another user's email or phone" (@($privateContact.Data).Count -eq 0 -or $privateContact.Status -ge 400)

  $profiles = @{}
  $lookupResult = Call-Api "GET" "/rest/v1/lookup_marital_statuses?select=id&is_active=eq.true&limit=1" $null $null
  $maritalStatusId = @($lookupResult.Data)[0].id
  Check "active marital status lookup available" ($lookupResult.Status -eq 200 -and -not [string]::IsNullOrWhiteSpace($maritalStatusId))
  $visibleCity = "Test city $run"
  $publishOnCreate = @{
    email = "rls-test-published-$run@example.com"; password = $password; publish_profile = $true
    profile = @{
      display_name = "Published Test Member"; gender = "female"; date_of_birth = "1990-01-01"
      marital_status_id = $maritalStatusId; city = $visibleCity; state = "Tamil Nadu"; country = "India"
      occupation = "Engineer"; full_address = "Synthetic private address"
      about_me = "A complete synthetic member profile created to verify visibility."
      partner_preferences = "Values kindness and honest communication."
    }
  }
  $published = Call-Api "POST" "/functions/v1/admin-create-user" $users["admin"].Token $publishOnCreate $null
  if ($published.Data.user_id) { $users["published"] = [pscustomobject]@{ Id = $published.Data.user_id } }
  Check "administrator can create and publish a complete profile in one action" ($published.Status -eq 200 -and $published.Data.profile_published -eq $true)
  if ($published.Data.user_id) {
    $createdProfile = Call-Api "GET" "/rest/v1/profiles?user_id=eq.$($published.Data.user_id)&select=id,status" $serviceKey $null
    $createdProfileId = @($createdProfile.Data)[0].id
    $discovered = Call-Api "POST" "/rest/v1/rpc/search_profiles" $users["userA"].Token @{ p_city = $visibleCity }
    Check "another member can discover the newly published profile" ($discovered.Status -eq 200 -and @($discovered.Data.id) -contains $createdProfileId)
    $detail = Call-Api "POST" "/rest/v1/rpc/get_profile_detail" $users["userB"].Token @{ p_profile_id = $createdProfileId }
    Check "another member can open the newly published profile" ($detail.Status -eq 200 -and $detail.Data.id -eq $createdProfileId)
    Check "published profile detail omits the private address" (-not ($detail.Data.PSObject.Properties.Name -contains "full_address"))
  }
  foreach ($name in @("userA", "userB", "userC")) {
    $response = Call-Api "GET" "/rest/v1/profiles?user_id=eq.$($users[$name].Id)&select=id,status" $serviceKey $null
    $profile = @($response.Data)[0]
    $profiles[$name] = $profile.id
    Check "admin provisioning creates draft profile $name" ($response.Status -eq 200 -and $profile.status -eq "draft")
    $publish = @{ p_profile_id = $profile.id; p_status = "approved"; p_reason = $null }
    Check "administrator cannot publish an incomplete draft $name" ((Call-Api "POST" "/rest/v1/rpc/admin_set_profile_status" $users["admin"].Token $publish).Status -ge 400)
    $consent = Call-Api "GET" "/rest/v1/consent_records?user_id=eq.$($users[$name].Id)&select=consent_type,policy_version,granted" $users[$name].Token $null
    Check "explicit fixture consent is recorded $name" ($consent.Status -eq 200 -and @($consent.Data).Count -eq 2 -and @($consent.Data | Where-Object { $_.policy_version -eq "v1" -and $_.granted }).Count -eq 2)
    $spoofConsent = Call-Api "POST" "/rest/v1/consent_records" $users[$name].Token @{ user_id = $users[$name].Id; consent_type = "terms_of_service"; policy_version = "fake"; granted = $true }
    Check "client cannot insert consent record $name" ($spoofConsent.Status -ge 400)
    $fixture = @{
      display_name = "RLS $name"
      gender = if ($name -eq "userA") { "male" } else { "female" }
      date_of_birth = "1990-01-01"
      marital_status_id = $maritalStatusId
      city = "Chennai"
      state = "Tamil Nadu"
      country = "India"
      occupation = "Engineer"
      about_me = "A complete test profile describing interests, values and family hopes."
    }
    $edit = @{
      p_user_id = $users[$name].Id; p_mobile_number = "+919876543210"; p_full_address = "Synthetic address"
      p_partner_preferences = "Values kindness, family and honest communication."
    }
    foreach ($key in $fixture.Keys) { $edit["p_$key"] = $fixture[$key] }
    Check "member cannot call admin profile editor $name" ((Call-Api "POST" "/rest/v1/rpc/admin_update_user_profile" $users[$name].Token $edit).Status -ge 400)
    Check "administrator saves full profile $name" ((Call-Api "POST" "/rest/v1/rpc/admin_update_user_profile" $users["admin"].Token $edit).Status -in @(200, 204))
    $preferences = Call-Api "GET" "/rest/v1/partner_preferences?profile_id=eq.$($profiles[$name])&select=additional_preferences" $users[$name].Token $null
    Check "member reads saved preferences $name" ($preferences.Status -eq 200 -and @($preferences.Data)[0].additional_preferences.description -eq $edit.p_partner_preferences)
    $reviewPayload = @{ p_profile_id = $profiles[$name] }
    Check "member cannot submit their profile $name" ((Call-Api "POST" "/rest/v1/rpc/submit_profile_for_review" $users[$name].Token $reviewPayload).Status -ge 400)
  }
  $assertRls = Call-Api "POST" "/rest/v1/rpc/assert_all_tables_rls" $serviceKey @{}
  Check "all app tables enforce forced RLS" ($assertRls.Status -eq 200 -or $assertRls.Status -eq 204)
  $searchDraft = Call-Api "POST" "/rest/v1/rpc/public_teaser_profiles" $null @{} ""
  Check "draft profiles excluded from public teaser" (-not ($searchDraft.Data | Where-Object { $_.display_name -like "rls-test*" }))

  $adminApprove = @{ p_profile_id = $profiles["userA"]; p_status = "approved"; p_reason = $null }
  $normalApprove = Call-Api "POST" "/rest/v1/rpc/admin_set_profile_status" $users["userA"].Token $adminApprove
  Check "normal user cannot approve profile" ($normalApprove.Status -ge 400)
  $selfPatch = Call-Api "PATCH" "/rest/v1/profiles?id=eq.$($profiles["userC"])" $users["userC"].Token @{ status = "approved" }
  Check "owner cannot self-approve" ($selfPatch.Status -ge 400)
  foreach ($name in @("userA", "userB", "userC")) {
    $approve = @{ p_profile_id = $profiles[$name]; p_status = "approved"; p_reason = $null }
    $review = Call-Api "POST" "/rest/v1/rpc/admin_set_profile_status" $users["admin"].Token $approve
    Check "administrator publishes complete draft directly $name" ($review.Status -eq 200 -and $review.Data.status -eq "approved")
  }
  $searchBody = @{
    p_limit = 50; p_cursor_created_at = $null; p_cursor_id = $null
  }
  $approvedSearch = Call-Api "POST" "/rest/v1/rpc/search_profiles" $users["userA"].Token $searchBody
  $approvedIds = @($approvedSearch.Data) | ForEach-Object { $_.id }
  if ($approvedIds -notcontains $profiles["userC"]) { Write-Output "INFO search status=$($approvedSearch.Status) error=$($approvedSearch.Error)" }
  Check "approved profile appears in search" ($approvedIds -contains $profiles["userC"])
  Check "approved profile detail is visible" ((Call-Api "POST" "/rest/v1/rpc/get_profile_detail" $users["userA"].Token @{ p_profile_id = $profiles["userC"] }).Status -eq 200)
  if ($users["managed"]) {
    $draftToken = $users["managed"].Token
    $draftSearch = Call-Api "POST" "/rest/v1/rpc/search_profiles" $draftToken @{ p_limit = 50; p_city = "Chennai" }
    $draftIds = @($draftSearch.Data) | ForEach-Object { $_.id }
    Check "draft member can search and Everyone includes both genders" ($draftSearch.Status -eq 200 -and $draftIds -contains $profiles["userA"] -and $draftIds -contains $profiles["userB"])
    $filterSearch = Call-Api "POST" "/rest/v1/rpc/search_profiles" $draftToken @{ p_limit = 50; p_city = "Chennai"; p_gender = "female" }
    $filterIds = @($filterSearch.Data) | ForEach-Object { $_.id }
    Check "explicit search filters still apply to draft members" ($filterSearch.Status -eq 200 -and $filterIds -contains $profiles["userB"] -and $filterIds -notcontains $profiles["userA"])
    Check "draft member can open a published profile" ((Call-Api "POST" "/rest/v1/rpc/get_profile_detail" $draftToken @{ p_profile_id = $profiles["userA"] }).Status -eq 200)
    $draftInterestPayload = @{ p_receiver_profile_id = $profiles["userA"]; p_message = "Hello from a draft member." }
    $draftInterest = Call-Api "POST" "/rest/v1/rpc/send_interest" $draftToken $draftInterestPayload
    Check "draft member can send interest to a published profile" ($draftInterest.Status -eq 200 -and $draftInterest.Data.status -eq "pending")
    $receivedInterest = Call-Api "GET" "/rest/v1/interests?id=eq.$($draftInterest.Data.id)&select=id,message" $users["userA"].Token $null
    Check "recipient can read the new interest" ($receivedInterest.Status -eq 200 -and @($receivedInterest.Data)[0].message -eq $draftInterestPayload.p_message)
    Check "duplicate interest from a draft member is refused" ((Call-Api "POST" "/rest/v1/rpc/send_interest" $draftToken $draftInterestPayload).Status -ge 400)
    $draftProfile = Call-Api "GET" "/rest/v1/profiles?user_id=eq.$($users["managed"].Id)&select=id" $draftToken $null
    Check "draft profile stays private to other members" ((Call-Api "POST" "/rest/v1/rpc/get_profile_detail" $users["userA"].Token @{ p_profile_id = @($draftProfile.Data)[0].id }).Status -ge 400)
  }
  $adminToken = $users["admin"].Token
  $memberToken = $users["userA"].Token
  $report = Call-Api "POST" "/rest/v1/rpc/report_profile" $memberToken @{ p_profile_id = $profiles["userB"]; p_category = "other"; p_description = "Synthetic report for the admin tab." }
  $reportPath = "/rest/v1/reports?id=eq.$($report.Data.id)&select=id,status,resolution_notes"
  $reportList = Call-Api "GET" $reportPath $adminToken $null
  Check "Reports tab can load member reports" ($reportList.Status -eq 200 -and @($reportList.Data)[0].status -eq "open")
  $reportUpdate = Call-Api "PATCH" $reportPath $adminToken @{ status = "resolved"; resolution_notes = "Checked in the admin tab"; resolved_at = (Get-Date).ToUniversalTime().ToString("o") }
  $reportRead = Call-Api "GET" $reportPath $adminToken $null
  Check "Reports tab can resolve a report" ($reportUpdate.Status -in @(200, 204) -and @($reportRead.Data)[0].status -eq "resolved")

  $request = Call-Api "POST" "/rest/v1/account_deletion_requests" $memberToken @{ user_id = $users["userA"].Id; status = "requested" }
  $requestPath = "/rest/v1/account_deletion_requests?user_id=eq.$($users["userA"].Id)&select=id,status,completed_at"
  $requestList = Call-Api "GET" $requestPath $adminToken $null
  Check "Deletion requests tab can load member requests" ($request.Status -in @(200, 201, 204) -and @($requestList.Data)[0].status -eq "requested")
  $requestId = @($requestList.Data)[0].id
  $requestUpdate = Call-Api "PATCH" "/rest/v1/account_deletion_requests?id=eq.$requestId" $adminToken @{ status = "completed"; reviewed_by = $users["admin"].Id; completed_at = (Get-Date).ToUniversalTime().ToString("o") }
  $requestRead = Call-Api "GET" $requestPath $adminToken $null
  Check "Deletion requests tab can mark a request processed" ($requestUpdate.Status -in @(200, 204) -and @($requestRead.Data)[0].status -eq "completed")

  $contactEmail = "rls-contact-$run@example.com"
  $contactMessage = Call-Api "POST" "/rest/v1/contact_messages" $null @{ name = "Synthetic contact"; email = $contactEmail; message = "A synthetic message for the admin inbox." }
  $contactPath = "/rest/v1/contact_messages?email=eq.$contactEmail&select=id,handled_at"
  $messageList = Call-Api "GET" $contactPath $adminToken $null
  $messageId = @($messageList.Data)[0].id
  Check "Contact messages tab can load new messages" ($contactMessage.Status -in @(200, 201, 204) -and $messageId)
  $messageUpdate = Call-Api "PATCH" "/rest/v1/contact_messages?id=eq.$messageId" $adminToken @{ handled_by = $users["admin"].Id; handled_at = (Get-Date).ToUniversalTime().ToString("o") }
  $messageRead = Call-Api "GET" $contactPath $adminToken $null
  Check "Contact messages tab can mark a message handled" ($messageUpdate.Status -in @(200, 204) -and @($messageRead.Data)[0].handled_at)
  $null = Call-Api "PATCH" "/rest/v1/profiles?id=eq.$($profiles["userC"])" $users["userC"].Token @{ city = "Coimbatore" }
  $profileRead = Call-Api "GET" "/rest/v1/profiles?id=eq.$($profiles["userC"])&select=status,city" $users["userC"].Token $null
  Check "member can read own profile and cannot edit it directly" ($profileRead.Status -eq 200 -and @($profileRead.Data)[0].status -eq "approved" -and @($profileRead.Data)[0].city -eq "Chennai")
  $null = Call-Api "PATCH" "/rest/v1/partner_preferences?profile_id=eq.$($profiles["userC"])" $users["userC"].Token @{ additional_preferences = @{ description = "Unauthorized update" } }
  $preferenceRead = Call-Api "GET" "/rest/v1/partner_preferences?profile_id=eq.$($profiles["userC"])" $users["userC"].Token $null
  Check "member cannot edit partner preferences directly" (@($preferenceRead.Data)[0].additional_preferences.description -eq "Values kindness, family and honest communication.")
  foreach ($state in @("suspended", "rejected", "deleted")) {
    $change = @{ p_profile_id = $profiles["userC"]; p_status = $state; p_reason = "rls test" }
    Check "admin sets profile $state" ((Call-Api "POST" "/rest/v1/rpc/admin_set_profile_status" $users["admin"].Token $change).Status -eq 200)
    $hidden = Call-Api "POST" "/rest/v1/rpc/get_profile_detail" $users["userA"].Token @{ p_profile_id = $profiles["userC"] }
    Check "$state profile hidden from detail" ($hidden.Status -ge 400)
  }

  $interest = Call-Api "POST" "/rest/v1/rpc/send_interest" $users["userA"].Token @{ p_receiver_profile_id = $profiles["userB"]; p_message = "hello" }
  Check "send interest" ($interest.Status -eq 200)
  Check "approved member can shortlist" ((Call-Api "POST" "/rest/v1/rpc/toggle_shortlist" $users["userA"].Token @{ p_profile_id = $profiles["userB"] }).Status -eq 200)
  $duplicate = Call-Api "POST" "/rest/v1/rpc/send_interest" $users["userA"].Token @{ p_receiver_profile_id = $profiles["userB"] }
  Check "duplicate interest blocked" ($duplicate.Status -ge 400)
  $spoof = Call-Api "POST" "/rest/v1/interests" $users["userA"].Token @{ sender_user_id = $users["userB"].Id; receiver_user_id = $users["userC"].Id }
  Check "interest sender spoof blocked" ($spoof.Status -ge 400)

  $beforeContact = Call-Api "POST" "/rest/v1/rpc/get_contact_details" $users["userA"].Token @{ p_target_user_id = $users["userB"].Id }
  Check "contact hidden before acceptance" ($beforeContact.Status -ge 400)
  $interestId = $interest.Data.id
  $senderAccept = Call-Api "POST" "/rest/v1/rpc/respond_interest" $users["userA"].Token @{ p_interest_id = $interestId; p_status = "accepted" }
  Check "sender cannot accept" ($senderAccept.Status -ge 400)
  $receiverAccept = Call-Api "POST" "/rest/v1/rpc/respond_interest" $users["userB"].Token @{ p_interest_id = $interestId; p_status = "accepted" }
  Check "receiver can accept" ($receiverAccept.Status -eq 200)
  Check "contact visible after acceptance" ((Call-Api "POST" "/rest/v1/rpc/get_contact_details" $users["userA"].Token @{ p_target_user_id = $users["userB"].Id }).Status -eq 200)
  Check "unrelated user cannot see contact" ((Call-Api "POST" "/rest/v1/rpc/get_contact_details" $users["userC"].Token @{ p_target_user_id = $users["userB"].Id }).Status -ge 400)
  $withdraw = Call-Api "POST" "/rest/v1/rpc/withdraw_interest" $users["userA"].Token @{ p_interest_id = $interestId }
  Check "sender can withdraw" ($withdraw.Status -eq 200)
  Check "contact hidden after withdrawal" ((Call-Api "POST" "/rest/v1/rpc/get_contact_details" $users["userA"].Token @{ p_target_user_id = $users["userB"].Id }).Status -ge 400)
  $blocked = Call-Api "POST" "/rest/v1/rpc/block_user" $users["userA"].Token @{ p_blocked_user_id = $users["userB"].Id; p_reason = "RLS regression test" }
  Check "owner can block account through RPC" ($blocked.Status -eq 204 -or $blocked.Status -eq 200)
  $blockedInterest = Call-Api "POST" "/rest/v1/rpc/send_interest" $users["userA"].Token @{ p_receiver_profile_id = $profiles["userB"] }
  Check "blocked pair cannot exchange interest" ($blockedInterest.Status -ge 400)
  $blockedSearch = Call-Api "POST" "/rest/v1/rpc/search_profiles" $users["userA"].Token $searchBody
  Check "blocked profile excluded from search" (-not (@($blockedSearch.Data) | Where-Object { $_.id -eq $profiles["userB"] }))
  Check "blocked profile hidden from detail" ((Call-Api "POST" "/rest/v1/rpc/get_profile_detail" $users["userA"].Token @{ p_profile_id = $profiles["userB"] }).Status -ge 400)
  Check "blocked pair cannot access contact" ((Call-Api "POST" "/rest/v1/rpc/get_contact_details" $users["userA"].Token @{ p_target_user_id = $users["userB"].Id }).Status -ge 400)

  $small = Join-Path $env:TEMP "rls-photo-$run.jpg"
  $text = Join-Path $env:TEMP "rls-file-$run.txt"
  $large = Join-Path $env:TEMP "rls-large-$run.jpg"
  [IO.File]::WriteAllBytes($small, [byte[]](0xFF, 0xD8, 0xFF, 0xD9))
  [IO.File]::WriteAllText($text, "not an image")
  [IO.File]::WriteAllBytes($large, (New-Object byte[] 5242881))
  $memberToken = $users["userA"].Token
  $adminToken = $users["admin"].Token
  $photoPath = "$($users["userA"].Id)/photo.jpg"
  Check "member cannot upload a pending photo" ((Storage-Call "POST" "photos-pending/$photoPath" $memberToken $small "image/jpeg") -ge 400)
  Check "member cannot upload an approved photo" ((Storage-Call "POST" "photos-approved/$photoPath" $memberToken $small "image/jpeg") -ge 400)
  Check "wrong photo MIME rejected" ((Storage-Call "POST" "photos-approved/$($users["userA"].Id)/file.txt" $adminToken $text "text/plain") -ge 400)
  Check "oversized photo rejected" ((Storage-Call "POST" "photos-approved/$($users["userA"].Id)/large.jpg" $adminToken $large "image/jpeg") -ge 400)
  Check "administrator uploads member photo" ((Storage-Call "POST" "photos-approved/$photoPath" $adminToken $small "image/jpeg") -eq 200)
  $photoRequest = @{ p_profile_id = $profiles["userA"]; p_storage_path = $photoPath; p_is_primary = $true }
  Check "member cannot attach a profile photo" ((Call-Api "POST" "/rest/v1/rpc/add_profile_photo" $memberToken $photoRequest).Status -ge 400)
  $added = Call-Api "POST" "/rest/v1/rpc/add_profile_photo" $adminToken $photoRequest
  Check "administrator attaches member photo" ($added.Status -eq 200 -and $added.Data.id)
  $photoRead = Call-Api "GET" "/rest/v1/profile_photos?profile_id=eq.$($profiles["userA"])" $memberToken $null
  Check "member can read photos uploaded by the admin" ($photoRead.Status -eq 200 -and @($photoRead.Data)[0].id -eq $added.Data.id)
  $null = Storage-Call "DELETE" "photos-approved/$photoPath" $memberToken $null "image/jpeg"
  Check "member's photo remains visible after a direct delete attempt" ((Storage-Call "GET" "photos-approved/$photoPath" $memberToken $null "image/jpeg") -eq 200)
  if ($users["managed"]) {
    $draftToken = $users["managed"].Token
    $photoPayload = @{ p_profile_id = $profiles["userA"] }
    $draftPhoto = Call-Api "POST" "/rest/v1/rpc/get_profile_photos" $draftToken $photoPayload
    Check "draft member can see a published profile photo" ($draftPhoto.Status -eq 200 -and @($draftPhoto.Data)[0].storage_path -eq $photoPath)
    Check "draft member can read published photo from Storage" ((Storage-Call "GET" "photos-approved/$photoPath" $draftToken $null "image/jpeg") -eq 200)
    Check "draft member can report a published profile" ((Call-Api "POST" "/rest/v1/rpc/report_profile" $draftToken @{ p_profile_id = $profiles["userA"]; p_category = "other"; p_description = "Synthetic draft member report." }).Status -eq 200)
    Check "draft member can block a published profile" ((Call-Api "POST" "/rest/v1/rpc/block_profile" $draftToken $photoPayload).Status -in @(200, 204))
    Check "blocked detail is hidden from a draft member" ((Call-Api "POST" "/rest/v1/rpc/get_profile_detail" $draftToken $photoPayload).Status -ge 400)
    Check "draft member cannot send interest to a blocked profile" ((Call-Api "POST" "/rest/v1/rpc/send_interest" $draftToken @{ p_receiver_profile_id = $profiles["userA"] }).Status -ge 400)
    Check "blocked photo is hidden from a draft member" ((Storage-Call "GET" "photos-approved/$photoPath" $draftToken $null "image/jpeg") -ge 400)
  }
  $removePayload = @{ p_photo_id = $added.Data.id }
  Check "member cannot remove their profile photo" ((Call-Api "POST" "/rest/v1/rpc/remove_profile_photo" $memberToken $removePayload).Status -ge 400)
  Check "administrator removes member photo" ((Call-Api "POST" "/rest/v1/rpc/remove_profile_photo" $adminToken $removePayload).Status -eq 200)
  Check "administrator deletes photo file" ((Storage-Call "DELETE" "photos-approved/$photoPath" $adminToken $null "image/jpeg") -eq 200)
  Check "cross-user horoscope read rejected" ((Storage-Call "GET" "horoscopes-private/$($users["userA"].Id)/missing.jpg" $users["userB"].Token $null "image/jpeg") -ge 400)
  $deletedUserId = $users["userA"].Id
  $deleteResult = Call-Api "POST" "/functions/v1/delete-user" $adminToken @{ user_id = $deletedUserId } $null
  Check "administrator can permanently delete a member who has audit history" ($deleteResult.Status -eq 200 -and $deleteResult.Data.ok -eq $true)
  $deletedAccount = Call-Api "GET" "/auth/v1/admin/users/$deletedUserId" $serviceKey $null $null
  Check "deleted member is removed from Auth" ($deletedAccount.Status -eq 404)
  $remainingAudit = Call-Api "GET" "/rest/v1/audit_logs?actor_user_id=eq.$deletedUserId&action=eq.block_user&select=id" $adminToken $null
  Check "permanent deletion preserves the member's audit record" ($remainingAudit.Status -eq 200 -and @($remainingAudit.Data).Count -gt 0)
  Remove-Item -LiteralPath $small, $text, $large -Force
}
finally {
  foreach ($name in $users.Keys) {
    try { Delete-User $users[$name].Id } catch {}
  }
}

if ($failures -gt 0) { exit 1 }
Write-Output "ALL TESTS PASSED"
